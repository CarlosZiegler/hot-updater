import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { runHu } from "./hu.ts";

let home: string;
beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), "hu-client-")));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

function setup() {
  const cwd = join(home, "app");
  const dir = join(home, ".config/hu");
  for (const path of [
    cwd,
    dir,
    join(home, ".config/hu-workspace-preview"),
    join(cwd, "node_modules/.bin"),
  ])
    mkdirSync(path, { recursive: true });
  const project = { name: "Atlas", slug: "atlas", id: "a", role: "admin" };
  const requests: Record<string, unknown>[] = [];
  const output: string[] = [];
  const tokens: string[] = [];
  const responses: Record<string, unknown> = {
    projects: { organization: "Studio", apps: [project] },
    create: project,
    details: {
      values: [
        {
          name: "SIGNING",
          environment: "production",
          kind: "credential",
          value: "private",
        },
      ],
      builds: [],
      activity: [{ action: "submit", state: "completed", created: 1 }],
      events: [],
      apple: null,
    },
    pull: { values: [{ name: "EXPO_PUBLIC_LABEL", value: "Hello; World" }] },
    build: { id: "run" },
    submit: { id: "run" },
    update: { id: "run" },
    finish: { ok: true },
    logout: { ok: true },
  };
  let now = 0;
  let pending = 1;
  const apple = vi.fn(async () => ({
    app: "Atlas",
    appId: "123",
    action: "preview",
    private: "redact",
  }));
  const deploy = vi.fn();
  const host = {
    home,
    cwd,
    now: () => now,
    wait: async (ms: number) => {
      now += ms;
    },
    print: (line: string) => output.push(line),
    apple,
    deploy,
    fetch: async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      expect(url).toBe(
        "https://updates-console.zietec.dev/api/auth/operations",
      );
      expect(init?.redirect).toBe("error");
      tokens.push(new Headers(init?.headers).get("authorization")!.slice(7));
      const body = JSON.parse(String(init?.body));
      requests.push(body);
      if (pending-- > 0 || responses[body.action] === undefined)
        return new Response(null, { status: 403 });
      return Response.json(responses[body.action]);
    },
  };
  const run = (...args: string[]) => runHu(args, host);
  const connect = async () => {
    await run("login");
    await run("projects", "link", "atlas");
  };
  const configure = (testOnly = false) => {
    writeFileSync(
      join(dir, "adapters.json"),
      JSON.stringify([
        {
          appId: "a",
          root: cwd,
          apple: { appId: "123", name: "Atlas", testOnly },
          android: { directory: cwd, scheme: "release", channel: "production" },
          ota: { directory: cwd, channel: "preview", platform: "ios" },
        },
      ]),
    );
    writeFileSync(
      join(home, ".config/hu-workspace-preview/apple.json"),
      JSON.stringify([
        {
          root: cwd,
          name: "Atlas",
          appId: "123",
          bundleIdentifier: "com.example.app",
          script: "release",
        },
      ]),
    );
    writeFileSync(join(cwd, "node_modules/.bin/hot-updater"), "fake");
  };
  return {
    run,
    connect,
    configure,
    requests,
    output,
    tokens,
    responses,
    project,
    dir,
    cwd,
    apple,
    deploy,
  };
}

it("pairs using a digest, polls, saves a private token and logs out", async () => {
  const { run, dir, output, tokens } = setup();
  await run("login");
  const file = join(dir, "session.json");
  const { token } = JSON.parse(readFileSync(file, "utf8"));
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  expect(tokens).toEqual([token, token]);
  expect(statSync(file).mode & 0o777).toBe(0o600);
  const digest = createHash("sha256").update(token).digest("hex");
  expect(output.join("")).toContain("/projects?pair=" + digest);
  expect(output.join("")).toContain("matches " + digest.slice(0, 8));
  expect(output.join("")).not.toContain(token);
  expect(await run("organizations", "list")).toEqual({
    organizations: ["Studio"],
  });
  await run("logout");
  expect(existsSync(file)).toBe(false);
});
it("times out without saving an unapproved session", async () => {
  const { run, responses, dir } = setup();
  delete responses.projects;
  await expect(run("login")).rejects.toThrow("timed out");
  expect(existsSync(join(dir, "session.json"))).toBe(false);
});
it("links an exact project and never uses the repository as a trusted origin", async () => {
  const { run, connect, cwd, project } = setup();
  await connect();
  expect(await run("projects", "create", "atlas", "--name", "Atlas")).toEqual(
    project,
  );
  expect(await run("credentials")).toEqual({
    credentials: [
      { name: "SIGNING", kind: "credential", environment: "production" },
    ],
  });
  expect(await run("builds")).toEqual({ builds: [] });
  expect(await run("submissions")).toMatchObject({
    apple: null,
    submissions: [{ state: "completed" }],
  });
  expect(await run("logs")).toMatchObject({ events: [] });
  writeFileSync(
    join(cwd, ".hu-project.json"),
    JSON.stringify({
      id: "a",
      slug: "atlas",
      origin: "https://other.example.com",
    }),
  );
  await expect(run("builds")).rejects.toThrow("Invalid project link");
});
it("pulls only safe public data and never overwrites an existing file", async () => {
  const { run, connect, cwd, responses } = setup();
  await connect();
  await run("env", "pull");
  expect(readFileSync(join(cwd, ".env.development.local"), "utf8")).toBe(
    "EXPO_PUBLIC_LABEL='Hello; World'\n",
  );
  await expect(run("env", "pull")).rejects.toThrow("never overwritten");
  for (const [name, value] of [
    ["SECRET", "private"],
    ["EXPO_PUBLIC_TEST", "$(echo unsafe)"],
    ["EXPO_PUBLIC_TEST", "a'\nother"],
  ]) {
    responses.pull = { values: [{ name, value }] };
    await expect(
      run("env", "pull", "--environment", "preview"),
    ).rejects.toThrow();
  }
  expect(existsSync(join(cwd, ".env.preview.local"))).toBe(false);
});
it("previews locally and requests server authorization before a confirmed Apple action", async () => {
  const { run, connect, configure, apple, requests, responses } = setup();
  await connect();
  await expect(run("build", "ios", "--confirm")).rejects.toThrow();
  configure();
  expect(JSON.stringify(await run("build", "ios"))).not.toContain("redact");
  expect(apple).toHaveBeenCalledWith({ command: "build", app: "Atlas" });
  expect(requests.some((r) => r.action === "build")).toBe(false);
  await run("submit", "--build", "9", "--confirm");
  expect(apple).toHaveBeenLastCalledWith({
    command: "submit",
    app: "Atlas",
    build: "9",
    confirm: true,
  });
  expect(requests.slice(-2)).toEqual([
    { action: "submit", appId: "a", production: true },
    { action: "finish", appId: "a", id: "run", success: true },
  ]);
  delete responses.build;
  await expect(run("build", "ios", "--submit", "--confirm")).rejects.toThrow();
  expect(apple).toHaveBeenLastCalledWith({
    command: "build",
    app: "Atlas",
    submit: true,
  });
});
it("limits developers to pinned test workflows and reports failures", async () => {
  const { run, connect, configure, project, requests, apple } = setup();
  await connect();
  project.role = "developer";
  configure();
  await expect(run("build", "ios", "--confirm")).rejects.toThrow("role");
  configure(true);
  await expect(run("build", "ios", "--submit", "--confirm")).rejects.toThrow();
  apple
    .mockResolvedValueOnce({
      app: "Atlas",
      appId: "123",
      action: "preview",
      private: "redact",
    })
    .mockRejectedValueOnce(new Error("hidden"));
  await expect(run("build", "ios", "--confirm")).rejects.toThrow(
    "Operation failed",
  );
  expect(requests.slice(-2)).toEqual([
    { action: "build", appId: "a", production: false },
    { action: "finish", appId: "a", id: "run", success: false },
  ]);
});
it("uses the locally pinned binary, platform and channel only", async () => {
  const { run, connect, configure, deploy, cwd } = setup();
  await connect();
  configure();
  await run("update");
  await expect(
    run("update", "--channel", "other", "--confirm"),
  ).rejects.toThrow();
  expect(deploy).not.toHaveBeenCalled();
  await run("update", "--confirm");
  expect(deploy).toHaveBeenCalledWith(
    join(cwd, "node_modules/.bin/hot-updater"),
    ["deploy", "--platform", "ios", "--channel", "preview"],
    cwd,
  );
});

it("lists accessible organizations and keeps subsequent commands on the linked account", async () => {
  const { run, responses, requests, project, cwd } = setup();
  const accounts = [
    { id: "org-one", name: "Studio" },
    { id: "org-two", name: "Studio Two" },
  ];
  const state = {
    accounts,
    organization: "Studio Two",
    accountId: "org-two",
    apps: [project],
  };
  responses.projects = state;
  await run("login");
  expect(await run("organizations", "list")).toEqual({
    organizations: ["Studio", "Studio Two"],
    accounts,
  });
  const scope = ["--account", "org-two"];
  expect(await run("projects", "list", ...scope)).toEqual(state);
  expect(requests.at(-1)).toEqual({ action: "projects", accountId: "org-two" });
  await run("projects", "create", "atlas", ...scope, "--name", "Atlas");
  expect(requests.at(-1)).toEqual({
    action: "create",
    accountId: "org-two",
    slug: "atlas",
    name: "Atlas",
  });
  await run("projects", "link", "atlas", ...scope);
  expect(
    JSON.parse(readFileSync(join(cwd, ".hu-project.json"), "utf8")),
  ).toMatchObject({
    accountId: "org-two",
    id: project.id,
  });
  await run("builds");
  expect(requests.slice(-2)).toEqual([
    { action: "projects", accountId: "org-two" },
    { action: "details", accountId: "org-two", appId: project.id },
  ]);
  state.accountId = "org-one";
  await expect(run("builds")).rejects.toThrow("requested account");
  expect(requests.at(-1)).toEqual({ action: "projects", accountId: "org-two" });
  await expect(run("builds", "--account", "org-one")).rejects.toThrow();
});

it("does not fall back to another account when the console ignores the selector", async () => {
  const { run, requests, cwd } = setup();
  await run("login");
  for (const command of ["create", "link"]) {
    await expect(
      run("projects", command, "atlas", "--account", "org-two"),
    ).rejects.toThrow("requested account");
  }
  expect(requests.every((item) => item.action === "projects")).toBe(true);
  expect(existsSync(join(cwd, ".hu-project.json"))).toBe(false);
  await expect(run("projects", "list", "--account", "")).rejects.toThrow();
  await expect(
    run("projects", "list", "--account", "a", "--account", "b"),
  ).rejects.toThrow();
});

it("pins the default account on new links even without an explicit selector", async () => {
  const { run, requests, responses, project } = setup();
  responses.projects = {
    organization: "Studio",
    accountId: "org",
    apps: [project],
  };
  await run("login");
  expect(await run("projects", "link", "atlas")).toMatchObject({
    accountId: "org",
  });
  responses.projects = {
    organization: "Studio",
    accountId: "org",
    apps: [{ ...project, id: "other" }],
  };
  await expect(run("logs")).rejects.toThrow("Invalid project link");
  expect(requests.at(-1)).toEqual({ action: "projects", accountId: "org" });
});

it("limits Android releases to the approved scheme and Google Play internal track", async () => {
  const { run, connect, configure, deploy, cwd, project, responses, requests } =
    setup();
  await connect();
  await expect(run("build", "android", "--confirm")).rejects.toThrow();
  configure();
  expect(await run("build", "android", "--submit")).toMatchObject({
    confirmed: false,
    preview: { submit: "play-internal" },
  });
  await expect(
    run("build", "android", "--track", "production", "--confirm"),
  ).rejects.toThrow();
  project.role = "developer";
  await expect(run("build", "android", "--confirm")).rejects.toThrow("role");
  expect(deploy).not.toHaveBeenCalled();
  project.role = "admin";
  responses["build-submit"] = { id: "release" };
  await run("build", "android", "--submit", "--confirm");
  expect(deploy).toHaveBeenCalledWith(
    join(cwd, "node_modules/.bin/hot-updater"),
    [
      "native-build",
      "android",
      "--scheme",
      "release",
      "--channel",
      "production",
      "--submit",
      "play-internal",
    ],
    cwd,
  );
  expect(requests.slice(-2)).toEqual([
    { action: "build-submit", appId: "a", production: true },
    { action: "finish", appId: "a", id: "release", success: true },
  ]);
});
