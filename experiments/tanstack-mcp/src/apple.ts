import { parseArgs } from "node:util";

import { z } from "zod";

export const appleUsage = `Usage: hu-preview apple <command> --app <name>

  status                             Compare the configured release with Apple
  builds [--limit 1..100]            List iOS builds and TestFlight states
  uploads [--limit 1..100]           Inspect Apple upload attempts
  submissions [--limit 1..100]       List App Store review submissions
  testflight                         List beta groups and build access
  build [--submit] [--confirm]       Dispatch the pinned iOS workflow
  submit --build N [--ipa PATH] [--verify | --confirm]
                                     Verify or upload a reviewed IPA
  distribute --build N --group ID [--confirm]
                                     Grant an internal group access
  metadata pull|validate|plan|push|screenshots [--confirm]

Build, upload, distribution and metadata changes default to previews.
Upload does not submit an app for App Store review. The MCP server is offline.`;

export class AppleError extends Error {}
const text = z.string().trim().min(1).max(120);
const number = z.string().regex(/^[1-9][0-9]{0,8}$/);
const base = { app: text };
const writes = { confirm: z.literal(true).optional() };
const list = {
  ...base,
  limit: number.transform(Number).pipe(z.number().max(100)).optional(),
};
const schema = z.discriminatedUnion("command", [
  z.strictObject({ ...base, command: z.literal("status") }),
  z.strictObject({ ...base, command: z.literal("testflight") }),
  z.strictObject({ ...list, command: z.literal("builds") }),
  z.strictObject({ ...list, command: z.literal("submissions") }),
  z.strictObject({ ...list, command: z.literal("uploads") }),
  z.strictObject({
    ...base,
    ...writes,
    command: z.literal("build"),
    submit: z.literal(true).optional(),
  }),
  z.strictObject({
    ...base,
    ...writes,
    command: z.literal("submit"),
    build: number,
    ipa: z.string().trim().min(1).optional(),
    verify: z.literal(true).optional(),
  }),
  z.strictObject({
    ...base,
    ...writes,
    command: z.literal("distribute"),
    build: number,
    group: z.uuid(),
  }),
  z.strictObject({
    ...base,
    ...writes,
    command: z.literal("metadata"),
    action: z.enum(["pull", "validate", "plan", "push", "screenshots"]),
  }),
]);
export type AppleCommand = z.output<typeof schema>;
export function parseApple(args: string[]): AppleCommand {
  const { values, positionals, tokens } = parseArgs({
    args,
    tokens: true,
    allowPositionals: true,
    options: {
      app: { type: "string" },
      build: { type: "string" },
      group: { type: "string" },
      limit: { type: "string" },
      ipa: { type: "string" },
      verify: { type: "boolean" },
      submit: { type: "boolean" },
      confirm: { type: "boolean" },
    },
  });
  const [command, action] = positionals;
  if (
    tokens.length !== Object.keys(values).length + positionals.length ||
    positionals.length !== (command === "metadata" ? 2 : 1) ||
    (values.confirm && values.verify) ||
    (values.confirm &&
      command === "metadata" &&
      action !== "push" &&
      action !== "screenshots")
  ) {
    throw new AppleError(appleUsage);
  }
  return schema.parse({ ...values, command, ...(action ? { action } : {}) });
}

type Release = {
  appId: string;
  bundleIdentifier: string;
  version: string;
  buildNumber: string;
};
export type Asc = (args: string[]) => unknown;
const attributes = z.record(z.string(), z.unknown());
const resource = z.object({
  type: z.string(),
  id: text,
  attributes,
  relationships: z.record(z.string(), z.unknown()).optional(),
});
const page = z.object({
  data: resource.array(),
  included: resource.array().optional(),
});
const relation = z.object({ data: z.object({ id: text }).nullable() });
const created = z.string().nullable().optional();
const buildFields = z.object({
  version: text,
  processingState: text,
  expired: z.boolean(),
  uploadedDate: created,
  expirationDate: created,
});
const groupFields = z.object({
  name: text,
  isInternalGroup: z.boolean(),
  hasAccessToAllBuilds: z.boolean(),
});

const uploadFields = z.object({
  cfBundleShortVersionString: text,
  cfBundleVersion: text,
  platform: z.literal("IOS"),
  createdDate: created,
  uploadedDate: created,
  state: z.object({ state: text }),
});

function readUploads(run: Asc, appId: string, limit: number, target?: Release) {
  const filter = target
    ? [
        "--cf-bundle-short-version",
        target.version,
        "--cf-bundle-version",
        target.buildNumber,
      ]
    : [];
  const result = page.parse(
    run([
      "builds",
      "uploads",
      "list",
      "--app",
      appId,
      "--platform",
      "IOS",
      ...filter,
      "--limit",
      String(limit),
    ]),
  );
  return result.data.map((row) => {
    const a = uploadFields.parse(row.attributes);
    if (
      target &&
      (a.cfBundleVersion !== target.buildNumber ||
        a.cfBundleShortVersionString !== target.version)
    )
      throw new AppleError("Unexpected upload returned by Apple.");
    return {
      id: row.id,
      version: a.cfBundleShortVersionString,
      build: a.cfBundleVersion,
      state: a.state.state,
      created: a.createdDate ?? null,
      uploaded: a.uploadedDate ?? null,
    };
  });
}

export function assertUnused(release: Release, run: Asc) {
  const [upload] = readUploads(run, release.appId, 1, release);
  if (upload)
    throw new AppleError(
      "Apple already has an upload record. Inspect apple uploads before retrying.",
    );
  const found = page.parse(
    run([
      "builds",
      "list",
      "--app",
      release.appId,
      "--platform",
      "IOS",
      "--version",
      release.version,
      "--build-number",
      release.buildNumber,
      "--processing-state",
      "all",
      "--limit",
      "1",
    ]),
  );
  if (found.data.length) throw new AppleError("Apple already has this build.");
}

export function queryApple(cmd: AppleCommand, release: Release, run: Asc) {
  const app = ["--app", release.appId];
  const ios = [...app, "--platform", "IOS"];
  const limit = ["--limit", String("limit" in cmd ? (cmd.limit ?? 20) : 20)];
  const builds = (filter: string[]) => {
    const { data, included = [] } = page.parse(
      run([
        "builds",
        "list",
        ...ios,
        "--processing-state",
        "all",
        "--include",
        "preReleaseVersion,buildBetaDetail",
        "--sort",
        "-uploadedDate",
        ...filter,
        ...limit,
      ]),
    );
    return data.map((row) => {
      const a = buildFields.parse(row.attributes);
      function related(field: string, type: string) {
        const id = relation.safeParse(row.relationships?.[field]).data?.data
          ?.id;
        return included.find((item) => item.type === type && item.id === id)
          ?.attributes;
      }
      const details = related("buildBetaDetail", "buildBetaDetails");
      return {
        id: row.id,
        version:
          text
            .nullish()
            .parse(
              related("preReleaseVersion", "preReleaseVersions")?.version,
            ) ?? null,
        build: a.version,
        processing: a.processingState,
        expired: a.expired,
        uploaded: a.uploadedDate,
        expires: a.expirationDate,
        internal: text.nullish().parse(details?.internalBuildState) ?? null,
        external: text.nullish().parse(details?.externalBuildState) ?? null,
      };
    });
  };
  const groups = () =>
    page
      .parse(run(["testflight", "groups", "list", ...app, "--paginate"]))
      .data.map((row) => {
        const a = groupFields.parse(row.attributes);
        return {
          id: row.id,
          name: a.name,
          internal: a.isInternalGroup,
          allBuilds: a.hasAccessToAllBuilds,
        };
      });
  const reviews = () =>
    page
      .parse(run(["review", "submissions", "list", ...ios, ...limit]))
      .data.map((r) => ({
        id: r.id,
        state: text.parse(r.attributes.state),
        submitted: created.parse(r.attributes.submittedDate) ?? null,
      }));
  switch (cmd.command) {
    case "builds":
      return { builds: builds([]) };
    case "uploads":
      return { uploads: readUploads(run, release.appId, cmd.limit ?? 20) };
    case "submissions":
      return { submissions: reviews() };
    case "testflight":
      return { groups: groups() };
    case "status": {
      const target = release.version;
      const versions = page.parse(
        run([
          "versions",
          "list",
          ...ios,
          "--version",
          target,
          "--include",
          "build",
          ...limit,
        ]),
      );
      const version = versions.data.find(
        (v) => v.attributes.versionString === target,
      );
      const attached = version
        ? relation.safeParse(version.relationships?.build)
        : undefined;
      const history = builds(["--version", target]);
      const exact =
        history.find(
          (b) => b.build === release.buildNumber && b.version === target,
        ) ??
        (history.length >= 20
          ? builds([
              "--version",
              target,
              "--build-number",
              release.buildNumber,
            ]).find(
              (b) => b.build === release.buildNumber && b.version === target,
            )
          : undefined);
      // The list can omit beta details just after processing finishes.
      if (exact?.processing === "VALID" && !exact.expired && !exact.internal) {
        try {
          const { data } = z
            .object({
              data: z.object({
                attributes: z.object({
                  internalBuildState: text.nullish(),
                  externalBuildState: text.nullish(),
                }),
              }),
            })
            .parse(
              run([
                "builds",
                "build-beta-detail",
                "view",
                "--build-id",
                exact.id,
              ]),
            );
          exact.internal = data.attributes.internalBuildState ?? null;
          exact.external = data.attributes.externalBuildState ?? exact.external;
        } catch {
          // Keep the last confirmed testing build when details are unavailable.
        }
      }
      const testingBuild = [exact, ...history].find(
        (b) =>
          b?.version === target &&
          b.processing === "VALID" &&
          !b.expired &&
          b.internal === "IN_BETA_TESTING",
      );
      const attempts = readUploads(run, release.appId, 20, release);
      const pending = attempts.find((a) => a.state === "AWAITING_UPLOAD");
      const fileCount =
        !exact && pending
          ? z
              .object({ data: z.array(z.unknown()) })
              .parse(
                run([
                  "builds",
                  "uploads",
                  "files",
                  "list",
                  "--upload",
                  pending.id,
                  "--paginate",
                ]),
              ).data.length
          : undefined;
      return {
        version: target,
        uploadAttempts: attempts,
        pendingFileCount: fileCount,
        uploadCheck: exact
          ? "build-exists"
          : attempts.length
            ? "inspect-existing-upload"
            : "no-record-found",
        expectedBuild: release.buildNumber,
        appleBuild: exact ?? null,
        latest: history[0] ?? null,
        activeInternalBuild: testingBuild?.build ?? null,
        storeState:
          text.nullish().parse(version?.attributes.appStoreState) ?? null,
        attachedBuildId: attached?.success
          ? (attached.data.data?.id ?? null)
          : undefined,
        submissions: reviews(),
        groups: groups(),
      };
    }
    case "distribute": {
      const matches = builds([
        "--version",
        release.version,
        "--build-number",
        cmd.build,
      ]);
      const [b] = matches;
      if (
        matches.length !== 1 ||
        b.build !== cmd.build ||
        b.version !== release.version ||
        b.processing !== "VALID" ||
        b.expired
      )
        throw new AppleError(
          "Expected one valid, unexpired iOS build in this release.",
        );
      const group = groups().find((g) => g.id === cmd.group);
      if (!group?.internal)
        throw new AppleError("Choose an internal group from this app.");
      const result = { version: b.version, build: b.build, group: group.name };
      if (group.allBuilds) return { ...result, action: "automatic-access" };
      const args = [
        "builds",
        "add-groups",
        "--build-id",
        z.uuid().parse(b.id),
        "--group",
        group.id,
      ];
      run([...args, "--dry-run"]);
      if (!cmd.confirm) return { ...result, action: "preview" };
      run(args);
      return { ...result, action: "group-added" };
    }
    default:
      throw new AppleError("Unsupported Apple query.");
  }
}
