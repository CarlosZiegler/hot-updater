import { z } from "zod";

const buildNumber = z.string().regex(/^[1-9]\d{0,8}$/);
const status = z.object({
  version: z.string().regex(/^\d+(?:\.\d+){1,2}$/),
  expectedBuild: buildNumber,
  activeInternalBuild: buildNumber.nullable(),
  appleBuild: z
    .object({ id: z.string(), processing: z.string(), expired: z.boolean() })
    .nullable(),
  uploadAttempts: z.array(z.object({ state: z.string() })),
  pendingFileCount: z.int().nonnegative().optional(),
  attachedBuildId: z.string().nullish(),
  storeState: z
    .string()
    .regex(/^[A-Z_]{1,60}$/)
    .nullable(),
});

// Project only facts the dashboard needs. A reservation is not a processed build.
export function appleOverview(input: unknown) {
  const apple = status.parse(input);
  const target = apple.appleBuild;
  const attempts = apple.uploadAttempts;
  function delivery() {
    if (target) {
      if (target.expired) return "expired";
      if (target.processing === "VALID") return "valid";
      if (target.processing === "PROCESSING") return "processing";
      if (["FAILED", "INVALID"].includes(target.processing)) return "failed";
      return "unknown";
    }
    if (!attempts.length) return "missing";
    if (attempts.length > 1) return "unknown";
    switch (attempts[0].state) {
      case "AWAITING_UPLOAD":
        return apple.pendingFileCount === 0 ? "empty" : "pending";
      case "PROCESSING":
        return "processing";
      case "COMPLETE":
        return "received";
      case "FAILED":
        return "failed";
      default:
        return "unknown";
    }
  }
  return {
    checkedAt: Date.now(),
    version: apple.version,
    build: apple.expectedBuild,
    activeInternalBuild: apple.activeInternalBuild,
    delivery: delivery(),
    storeState: apple.storeState,
    selection:
      apple.attachedBuildId === undefined
        ? "unknown"
        : apple.attachedBuildId === null
          ? "none"
          : apple.attachedBuildId === target?.id
            ? "selected"
            : "other",
  };
}
