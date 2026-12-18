import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { z } from "zod";

import { runApple, selectProject } from "./apple-host.ts";
import type { AppleCommand } from "./apple.ts";
import { McpError, runMcp } from "./mcp-live.ts";

const usage = `Usage: hu <command>
  login | logout | organizations list
  mcp login|status|serve|logout [profile]
  projects list [--account <id>]
  projects create <slug> [--name <display-name>] [--account <id>]
  projects link <slug> [--account <id>]
  builds | submissions | logs | credentials
  env pull [--environment development|preview|production]
  build ios|android [--submit] [--confirm]
  submit [ios] --build <number> [--confirm]
  update [--confirm]

Release commands preview by default. See hu.md for host-specific adapters.`;

const defaultOrigin = "https://updates-console.zietec.dev";
const originSchema = z
  .string()
  .url()
  .refine(
    (value) => value.startsWith("https://") && new URL(value).origin === value,
  );
const sessionSchema = z.strictObject({
  origin: originSchema,
  token: z.string().regex(/^[0-9a-f]{64}$/),
});
type Session = z.output<typeof sessionSchema>;
const slug = z
  .string()
  .max(48)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const id = z.string().min(1).max(128);
const role = z.enum(["viewer", "developer", "publisher", "admin"]);
const app = z.object({ id, slug, name: z.string(), role });
const account = id.regex(/^[A-Za-z0-9._-]+$/);
const projects = z.object({
  organization: z.string(),
  accountId: account.optional(),
  accounts: z.array(z.object({ id: account, name: z.string() })).optional(),
  apps: z.array(app),
});
const link = z.strictObject({
  id,
  slug,
  origin: originSchema,
  accountId: account.optional(),
});
const environment = z.enum(["development", "preview", "production"]);
const directory = z.string().refine(isAbsolute);
const adapter = z.strictObject({
  appId: id,
  root: directory,
  origin: originSchema.default(defaultOrigin),
  apple: z
    .strictObject({
      name: z.string().min(1),
      appId: z.string().regex(/^[1-9]\d+$/),
      testOnly: z.boolean().optional(),
    })
    .optional(),
  android: z
    .strictObject({
      directory,
      scheme: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/),
      channel: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/),
    })
    .optional(),
  ota: z
    .strictObject({
      directory,
      channel: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/),
      platform: z.enum(["ios", "android"]),
    })
    .optional(),
});

class HuError extends Error {}

type Runtime = {
  home: string;
  cwd: string;
  fetch: typeof fetch;
  now: () => number;
  wait: (ms: number) => Promise<void>;
  print: (line: string) => void;
  apple: (cmd: AppleCommand) => Promise<unknown>;
  deploy: (binary: string, args: string[], cwd: string) => void;
};

const runtime = (): Runtime => ({
  home: homedir(),
  cwd: process.cwd(),
  fetch,
  now: Date.now,
  wait: (ms) => sleep(ms),
  print: (line) => console.log(line),
  apple: runApple,
  deploy: (binary, args, cwd) => {
    const result = spawnSync(binary, args, {
      cwd,
      stdio: "ignore",
      shell: false,
      timeout: 900_000,
    });
    if (result.status !== 0)
      throw new HuError("Update failed. Check the console before retrying.");
  },
});

function read(path: string, secret = false): unknown {
  const stat = lstatSync(path);
  if (!stat.isFile() || (secret && stat.mode & 0o077))
    throw new HuError(
      "Use a regular file and keep session permissions at 0600.",
    );
  return JSON.parse(readFileSync(path, "utf8"));
}

function create(path: string, data: string) {
  try {
    writeFileSync(path, data, { flag: "wx", mode: 0o600 });
  } catch {
    throw new HuError(
      "Cannot create the output file. Existing files are never overwritten.",
    );
  }
}

async function post(
  host: Runtime,
  session: Session,
  body: Record<string, unknown>,
  timeout = 15_000,
) {
  const response = await host.fetch(session.origin + "/api/auth/operations", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + session.token,
    },
    body: JSON.stringify(body),
  });
  if (response.status === 403 && body.action === "projects") return null;
  if (!response.ok)
    throw new HuError(
      "Operation denied or unavailable. Check your login and role.",
    );
  return (await response.json()) as unknown;
}

async function login(host: Runtime, origin: string, file: string) {
  const token = randomBytes(32).toString("hex");
  const challenge = createHash("sha256").update(token).digest("hex");
  const session = { origin, token };
  host.print(
    `Open ${origin}/projects?pair=${challenge}\nApprove only if the code matches ${challenge.slice(0, 8)}.`,
  );
  const deadline = host.now() + 180_000;
  while (host.now() < deadline) {
    const result = await post(
      host,
      session,
      { action: "projects" },
      Math.max(1, Math.min(15_000, deadline - host.now())),
    );
    if (result !== null) {
      const account = projects.parse(result);
      const temporary = file + "." + randomBytes(12).toString("hex");
      create(temporary, JSON.stringify(session) + "\n");
      try {
        renameSync(temporary, file);
      } catch (error) {
        unlinkSync(temporary);
        throw error;
      }
      return { signedIn: true, organization: account.organization };
    }
    await host.wait(Math.max(0, Math.min(2000, deadline - host.now())));
  }
  throw new HuError("Pairing timed out. Run hu login again.");
}

function saveEnvironment(input: unknown, stage: string, cwd: string) {
  const { values } = z
    .object({
      values: z.array(
        z.strictObject({
          name: z
            .string()
            .max(80)
            .regex(/^EXPO_PUBLIC_[A-Z0-9_]+$/),
          value: z
            .string()
            .max(65536)
            .regex(/^[^'\r\n`$\\]*$/)
            .refine((v) => !v.includes("\0")),
        }),
      ),
    })
    .parse(input);
  if (!values.length)
    throw new HuError("No public variables for this environment.");
  if (new Set(values.map((v) => v.name)).size !== values.length)
    throw new HuError("Duplicate public variable name.");
  const file = ".env." + stage + ".local";
  create(
    join(cwd, file),
    values.map(({ name, value }) => name + "='" + value + "'\n").join(""),
  );
  return { file, count: values.length };
}

type Write = {
  action: "build" | "submit" | "update";
  confirm: boolean;
  submit?: boolean;
  platform?: "ios" | "android";
  build?: string;
};
function releasePlan(
  host: Runtime,
  origin: string,
  project: z.output<typeof app>,
  write: Write,
) {
  const configs = adapter
    .array()
    .parse(read(join(host.home, ".config/hu/adapters.json")));
  const matches = configs.filter(
    (c) => c.appId === project.id && c.origin === origin,
  );
  const config = matches[0];
  const cwd = realpathSync(host.cwd);
  if (matches.length !== 1 || realpathSync(config.root) !== cwd)
    throw new HuError(
      "No unique local adapter matches this app and directory.",
    );
  const { apple, ota } = config;
  const production =
    write.platform === "android" ||
    write.action !== "build" ||
    !apple?.testOnly ||
    Boolean(write.submit);
  if (project.role === "viewer" || (production && project.role === "developer"))
    throw new HuError("Your project role cannot perform this action.");

  if (write.action === "update" || write.platform === "android") {
    const target = write.action === "update" ? ota : config.android;
    if (!target)
      throw new HuError("Configure an approved local adapter first.");
    const dir = realpathSync(target.directory);
    const binary = join(dir, "node_modules/.bin/hot-updater");
    for (const path of [dir, realpathSync(binary)]) {
      const rel = relative(cwd, path);
      if (isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep))
        throw new HuError(
          "Update tools must stay inside the approved project.",
        );
    }
    if ("scheme" in target) {
      const args = [
        "native-build",
        "android",
        "--scheme",
        target.scheme,
        "--channel",
        target.channel,
      ];
      if (write.submit) args.push("--submit", "play-internal");
      return {
        production,
        preview: async () => ({
          platform: "android",
          scheme: target.scheme,
          channel: target.channel,
          submit: write.submit ? "play-internal" : null,
        }),
        execute: async () => {
          host.deploy(binary, args, dir);
        },
      };
    }
    const args = [
      "deploy",
      "--platform",
      target.platform,
      "--channel",
      target.channel,
    ];
    return {
      production,
      preview: async () => ({
        channel: target.channel,
        platform: target.platform,
      }),
      execute: async () => {
        host.deploy(binary, args, dir);
      },
    };
  }
  if (!apple || (apple.testOnly && production))
    throw new HuError(
      "Configure an approved Apple adapter for this operation.",
    );
  const command: AppleCommand =
    write.action === "build"
      ? {
          command: "build",
          app: apple.name,
          ...(write.submit ? { submit: true as const } : {}),
        }
      : {
          command: "submit",
          app: apple.name,
          build: z
            .string()
            .regex(/^[1-9]\d{0,8}$/)
            .parse(write.build),
        };
  const target = selectProject(
    command,
    read(join(host.home, ".config/hu-workspace-preview/apple.json")),
  );
  if (target.appId !== apple.appId || realpathSync(target.root) !== cwd)
    throw new HuError(
      "The Apple target differs from the approved app or directory.",
    );
  return {
    production,
    preview: async () =>
      z
        .object({
          app: z.literal(apple.name),
          appId: z.literal(apple.appId),
          action: z.literal("preview"),
          version: z.string().optional(),
          build: z.string().optional(),
          revision: z.string().optional(),
          repository: z.string().optional(),
          branch: z.string().optional(),
          file: z.string().optional(),
          submit: z.string().optional(),
        })
        .parse(await host.apple(command)),
    execute: async () => {
      await host.apple({ ...command, confirm: true });
    },
  };
}

async function release(
  host: Runtime,
  session: Session,
  accountId: string | undefined,
  project: z.output<typeof app>,
  write: Write,
) {
  const plan = releasePlan(host, session.origin, project, write);
  const summary = {
    project: project.slug,
    accountId,
    operation: write.action,
    preview: await plan.preview(),
  };
  if (!write.confirm) return { ...summary, confirmed: false };
  host.print(JSON.stringify(summary, null, 2));
  const appId = project.id;
  const start = z.object({ id }).parse(
    await post(host, session, {
      action:
        write.action === "build" && write.submit
          ? "build-submit"
          : write.action,
      accountId,
      appId,
      production: plan.production,
    }),
  );
  const success = await plan.execute().then(
    () => true,
    () => false,
  );
  try {
    await post(host, session, {
      action: "finish",
      accountId,
      appId,
      id: start.id,
      success,
    });
  } catch {
    throw new HuError(
      "Could not report completion. Check remote state before retrying.",
    );
  }
  if (!success)
    throw new HuError("Operation failed. Check remote state before retrying.");
  return { project: project.slug, operation: write.action, confirmed: true };
}

function details(action: string, data: unknown) {
  const time = z.number();
  const text = z.string();
  const activity = z.object({
    action: text,
    state: text,
    created: time,
    durationSeconds: z.int().nonnegative().nullish(),
    cacheHits: z.int().nonnegative().nullish(),
    cacheTasks: z.int().nonnegative().nullish(),
  });
  const events = z.array(z.object({ type: text, state: text, received: time }));
  switch (action) {
    case "logs":
      return z.object({ activity: activity.array(), events }).parse(data);
    case "builds":
      return z
        .object({
          builds: z.array(
            z.object({
              platform: text,
              version: text,
              channel: text,
              source: text,
              created: time,
              cache: text.nullable(),
            }),
          ),
        })
        .parse(data);
    case "submissions": {
      const field = text.nullable().optional();
      const { apple, activity: history } = z
        .object({
          apple: z
            .object({
              checkedAt: time,
              version: field,
              build: field,
              activeInternalBuild: field,
              delivery: field,
              storeState: field,
              selection: field,
            })
            .nullable(),
          activity: activity.array(),
        })
        .parse(data);
      return {
        apple: apple && {
          ...apple,
          stale: Date.now() - apple.checkedAt > 30 * 60_000,
        },
        submissions: history.filter(
          (row) => row.action === "submit" || row.action === "build-submit",
        ),
      };
    }
    case "credentials": {
      const { values } = z
        .object({
          values: z.array(z.object({ name: text, kind: text, environment })),
        })
        .parse(data);
      return { credentials: values.filter((row) => row.kind === "credential") };
    }
    default:
      throw new HuError(usage);
  }
}

function parse(args: string[]) {
  const { tokens, positionals, values } = parseArgs({
    args,
    tokens: true,
    allowPositionals: true,
    options: {
      confirm: { type: "boolean" },
      submit: { type: "boolean" },
      build: { type: "string" },
      name: { type: "string" },
      account: { type: "string" },
      environment: { type: "string" },
    },
  });
  const [command, sub, value] = positionals;
  const keys = Object.keys(values);
  const check = (length: number, ...options: string[]) => {
    if (
      positionals.length !== length ||
      keys.some((k) => !options.includes(k)) ||
      tokens.length !== length + keys.length
    )
      throw new HuError(usage);
  };
  switch (command) {
    case "login":
    case "logout":
    case "builds":
    case "submissions":
    case "logs":
    case "credentials":
      check(1);
      return { command };
    case "organizations":
    case "projects":
      if (sub === "list") {
        check(2, ...(command === "projects" ? ["account"] : []));
        return { command, accountId: account.optional().parse(values.account) };
      }
      if (command === "projects" && (sub === "create" || sub === "link")) {
        check(3, "account", ...(sub === "create" ? ["name"] : []));
        return {
          command: sub,
          accountId: account.optional().parse(values.account),
          slug: slug.parse(value),
          name: values.name ?? value,
        };
      }
      break;
    case "env":
      if (sub === "pull") {
        check(2, "environment");
        return {
          command,
          stage: environment.parse(values.environment ?? "development"),
        };
      }
      break;
    case "build":
      if (sub === "ios" || sub === "android") {
        check(2, "submit", "confirm");
        return {
          command,
          platform: sub as "ios" | "android",
          submit: values.submit,
          confirm: !!values.confirm,
        };
      }
      break;
    case "submit":
      check(sub === "ios" ? 2 : 1, "build", "confirm");
      return {
        command,
        build: z
          .string()
          .regex(/^[1-9]\d{0,8}$/)
          .parse(values.build),
        confirm: !!values.confirm,
      };
    case "update":
      check(1, "confirm");
      return { command, confirm: !!values.confirm };
  }
  throw new HuError(usage);
}

async function projectList(
  host: Runtime,
  session: Session,
  accountId?: string,
) {
  const access = await post(host, session, { action: "projects", accountId });
  if (!access)
    throw new HuError("Session expired or access denied. Run hu login.");
  const state = projects.parse(access);
  // A legacy host might silently ignore accountId. Never act on its default.
  if (accountId && state.accountId !== accountId)
    throw new HuError("The console did not confirm the requested account.");
  return state;
}

export async function runHu(args: string[], host: Runtime = runtime()) {
  const options = args[0] === "mcp" ? null : parse(args);
  const dir = join(host.home, ".config/hu");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = lstatSync(dir);
  if (!stat.isDirectory() || stat.mode & 0o022)
    throw new HuError("Keep the hu configuration directory private.");
  const path = join(dir, "config.json");
  const origin = existsSync(path)
    ? z.strictObject({ origin: originSchema }).parse(read(path)).origin
    : defaultOrigin;
  if (!options) return runMcp(args.slice(1), dir, origin, host);
  const { command } = options;
  const file = join(dir, "session.json");
  if (command === "login") return login(host, origin, file);
  if (!existsSync(file)) throw new HuError("Run hu login first.");
  const session = sessionSchema.parse(read(file, true));
  if (session.origin !== origin)
    throw new HuError("Console origin changed. Run hu login again.");
  if (command === "logout") {
    try {
      await post(host, session, { action: "logout" });
    } finally {
      unlinkSync(file);
    }
    return { signedOut: true };
  }
  if (command === "create") {
    if (options.accountId) await projectList(host, session, options.accountId);
    return app.parse(
      await post(host, session, {
        action: "create",
        accountId: options.accountId,
        slug: options.slug,
        name: options.name,
      }),
    );
  }
  if (command === "organizations") {
    const state = await projectList(host, session);
    return {
      organizations: state.accounts?.map((row) => row.name) ?? [
        state.organization,
      ],
      ...(state.accounts && { accounts: state.accounts }),
    };
  }
  if (command === "projects")
    return projectList(host, session, options.accountId);
  const mapping = join(host.cwd, ".hu-project.json");
  if (command === "link") {
    const state = await projectList(host, session, options.accountId);
    const matches = state.apps.filter((a) => a.slug === options.slug);
    if (matches.length !== 1)
      throw new HuError("Choose one accessible project slug.");
    const binding = {
      id: matches[0].id,
      slug: options.slug,
      origin,
      ...(state.accountId && { accountId: state.accountId }),
    };
    create(mapping, JSON.stringify(binding, null, 2) + "\n");
    return binding;
  }
  if (!existsSync(mapping))
    throw new HuError("Run hu projects link <slug> first.");
  const linked = link.parse(read(mapping));
  const state = await projectList(host, session, linked.accountId);
  const project = state.apps.find(
    (a) => a.slug === linked.slug && a.id === linked.id,
  );
  if (!project || linked.origin !== origin)
    throw new HuError("Invalid project link for this console.");
  const appId = project.id;
  if (command === "build" || command === "submit" || command === "update") {
    return release(host, session, state.accountId, project, {
      action: command,
      confirm: !!options.confirm,
      build: options.build,
      submit: options.submit,
      platform: options.platform,
    });
  }
  if (command === "env") {
    const data = await post(host, session, {
      action: "pull",
      accountId: state.accountId,
      appId,
      environment: options.stage,
    });
    return saveEnvironment(data, environment.parse(options.stage), host.cwd);
  }
  return details(
    command,
    await post(host, session, {
      action: "details",
      accountId: state.accountId,
      appId,
    }),
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("--help")) console.log(usage);
  else
    try {
      const output = await runHu(args);
      if (output !== undefined) console.log(JSON.stringify(output, null, 2));
    } catch (error) {
      console.error(
        error instanceof HuError || error instanceof McpError
          ? error.message
          : "Check the command and local project configuration. Verify remote state before retrying a release.",
      );
      process.exitCode = 1;
    }
}
