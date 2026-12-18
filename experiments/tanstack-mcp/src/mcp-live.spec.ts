import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, beforeEach, expect, it } from "vitest";

import { runHu } from "./hu.ts";

let home: string;
let dir: string;
const origin = "https://console.example.com";
const project = { name: "Atlas", slug: "atlas", expires: Date.now() + 60000 };
const data = {
  project,
  asOf: new Date().toISOString(),
  builds: [
    {
      version: "1",
      channel: "beta",
      source: "local",
      platform: "ios",
      cache: null,
      created: 1,
      artifact: "hidden",
    },
  ],
  activity: [
    { action: "submit", state: "failed", created: 2, user: "hidden" },
    {
      action: "build-submit",
      state: "completed",
      created: 1,
      durationSeconds: 42,
      cacheHits: 2,
      cacheTasks: 3,
    },
  ],
  apple: [
    {
      organization: "demo",
      project: "atlas",
      version: "1.2",
      build: "2",
      checkedAt: 1,
      activeInternalBuild: "1",
      delivery: "processing",
      selection: "none",
      storeState: null,
      unknown: "hidden",
    },
  ],
  secrets: ["hidden"],
};
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "hu-mcp-test-"));
  dir = join(home, ".config/hu");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "config.json"), JSON.stringify({ origin }));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

it("pairs separately from hu login and saves only the approved profile", async () => {
  const existing = join(dir, "session.json");
  writeFileSync(existing, "existing CLI user");
  const file = join(dir, "mcp-test.json");
  let time = Date.now();
  const issued = time;
  let proof = "";
  const printed: string[] = [];
  let calls = 0;
  const run = (...args: string[]) =>
    runHu(["mcp", ...args, "test"], {
      home,
      cwd: home,
      apple: async () => null,
      deploy: () => {},
      now: () => time,
      wait: async (ms) => {
        time += ms;
      },
      print: (line) => printed.push(line),
      fetch: async (url, init) => {
        expect(url).toBe(origin + "/api/auth/mcp");
        expect(init?.redirect).toBe("error");
        const auth = new Headers(init?.headers).get("authorization");
        expect(auth).toMatch(/^Bearer hu_mcp_[a-f0-9]{64}$/);
        if (!proof) proof = auth!.slice(7);
        expect(auth).toBe("Bearer " + proof);
        const body = JSON.parse(String(init?.body));
        if (body.action === "exchange") {
          expect(body.issued).toBe(issued);
          expect(existsSync(file)).toBe(false);
          if (calls++ === 0) return new Response(null, { status: 403 });
          return Response.json({
            project: project.name,
            expires: project.expires,
          });
        }
        if (body.action === "read") return Response.json(data);
        expect(body.action).toBe("logout");
        return Response.json({ ok: true });
      },
    });
  await expect(run("status")).rejects.toThrow("hu mcp login test");
  expect(await run("login")).toEqual({
    project: "Atlas",
    expires: project.expires,
  });
  const code =
    issued +
    "-" +
    createHash("sha256")
      .update("pair:" + issued + ":" + proof)
      .digest("hex")
      .slice(0, 32);
  expect(printed[0]).toContain(origin + "/projects?settings=mcp");
  expect(printed[0]).toContain(code);
  expect(printed[0]).not.toContain(proof);
  expect(statSync(file).mode & 0o777).toBe(0o600);
  expect(await run("status")).toEqual(project);
  await expect(run("login")).rejects.toThrow("in use");
  time = project.expires;
  await expect(run("status")).rejects.toThrow("hu mcp login");
  await run("logout");
  expect(existsSync(file)).toBe(false);
  expect(readFileSync(existing, "utf8")).toBe("existing CLI user");
});

it("serves only scoped tools over stdio and rechecks authorization on each call", async () => {
  const client = new Client({ name: "test", version: "0.1.0" });
  const stub = join(home, "synthetic.mjs");
  const token = "hu_mcp_" + "f".repeat(64);
  writeFileSync(
    join(dir, "mcp-default.json"),
    JSON.stringify({ origin, token, expires: project.expires }),
    { mode: 0o600 },
  );
  writeFileSync(
    stub,
    [
      "let count=0;",
      "globalThis.fetch=async (url,options)=>{",
      'if(url !== "' +
        origin +
        '/api/auth/mcp" || options.headers.authorization!=="Bearer ' +
        token +
        '" || JSON.parse(options.body).action!=="read")throw Error("unexpected request");',
      "if(++count>4)return new Response(null,{status:403});",
      "return Response.json(" + JSON.stringify(data) + ");",
      "};",
    ].join("\n"),
  );
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["--import", stub, "src/hu.ts", "mcp", "serve"],
        env: { HOME: home },
      }),
    );
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "get_insights",
      "list_activity",
      "list_apps",
      "list_native_builds",
      "list_submissions",
    ]);
    for (const tool of tools) expect(tool.annotations?.readOnlyHint).toBe(true);
    const call = (name: string) => client.callTool({ name, arguments: {} });
    const builds = await call("list_native_builds");
    expect(builds.structuredContent).toMatchObject({
      builds: [{ platform: "ios" }],
    });
    expect(JSON.stringify(builds)).not.toContain("hidden");
    const submissions = await call("list_submissions");
    expect(submissions.structuredContent).toMatchObject({
      submissions: [{ action: "submit" }, { action: "build-submit" }],
      apple: [{ activeInternalBuild: "1", build: "2", stale: true }],
    });
    expect(JSON.stringify(submissions)).not.toContain("hidden");
    expect((await call("get_insights")).structuredContent).toMatchObject({
      builds: 1,
      failed: 1,
      operations: 2,
      ciSeconds: 42,
      cacheHits: 2,
      cacheTasks: 3,
      staleAppleReports: 1,
    });
    const denied = await call("list_apps");
    expect(denied.isError).toBe(true);
    expect(JSON.stringify(denied)).not.toContain(token);
  } finally {
    await client.close();
  }
});

it("lists accessible projects and forwards both slugs before applying the result limit", async () => {
  const client = new Client({ name: "test", version: "0.1.0" });
  const apps = [
    {
      name: "Atlas",
      slug: "atlas",
      organization: "studio",
      organizationName: "Studio",
    },
    {
      name: "Atlas",
      slug: "atlas",
      organization: "north",
      organizationName: "North",
    },
  ];
  const stub = join(home, "directory.mjs");
  writeFileSync(
    join(dir, "mcp-default.json"),
    JSON.stringify({
      origin,
      token: "hu_mcp_" + "e".repeat(64),
      expires: project.expires,
    }),
    { mode: 0o600 },
  );
  const response = {
    ...data,
    project: undefined,
    apps,
    scope: "global",
    expires: project.expires,
    builds: apps.map((app) => ({
      ...data.builds[0],
      organization: app.organization,
      project: app.slug,
    })),
    activity: [],
  };
  writeFileSync(
    stub,
    [
      "globalThis.fetch=async(_,options)=>{",
      "const data=" + JSON.stringify(response) + ";",
      "const body=JSON.parse(options.body);",
      'if(body.action!=="read")throw Error("unexpected command");',
      'if(body.organization==="north"&&body.project==="atlas"){data.apps.shift();data.builds.shift()}',
      "return Response.json(data)};",
    ].join("\n"),
  );
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["--import", stub, "src/hu.ts", "mcp", "serve"],
        env: { HOME: home },
      }),
    );
    const list = await client.callTool({ name: "list_apps", arguments: {} });
    expect(list.structuredContent).toMatchObject({ apps });
    const narrowed = await client.callTool({
      name: "list_native_builds",
      arguments: { organization: "north", project: "atlas", limit: 1 },
    });
    expect(narrowed.structuredContent).toMatchObject({
      scope: "global",
      builds: [{ organization: "north", project: "atlas" }],
    });
    expect(JSON.stringify(narrowed)).not.toContain("hidden");
    expect(
      (
        await client.callTool({
          name: "get_insights",
          arguments: { project: "atlas" },
        })
      ).isError,
    ).toBe(true);
    expect(
      (await client.callTool({ name: "get_insights", arguments: {} }))
        .structuredContent,
    ).toMatchObject({ builds: 2 });
  } finally {
    await client.close();
  }
});
