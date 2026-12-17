export const deliveries = [
  "empty",
  "pending",
  "processing",
  "valid",
  "expired",
  "failed",
  "received",
  "missing",
  "unknown",
] as const;
export const selections = ["selected", "other", "none", "unknown"] as const;

export interface AppleRelease {
  app?: string;
  checkedAt: number;
  version: string;
  build: string;
  activeInternalBuild: string | null;
  delivery: (typeof deliveries)[number];
  selection: (typeof selections)[number];
  storeState: string | null;
}
