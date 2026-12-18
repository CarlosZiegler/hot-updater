import { retainSearchParams } from "@tanstack/react-router";

import { projectDestination } from "./release-navigation";

type ReleaseSearch = { fromWorkspace?: string };

export const releaseSearch = {
  validateSearch: (raw: Record<string, unknown>): ReleaseSearch => {
    const { fromWorkspace } = raw;
    return typeof fromWorkspace === "string" &&
      projectDestination(fromWorkspace).account
      ? { fromWorkspace }
      : {};
  },
  search: {
    middlewares: [retainSearchParams<ReleaseSearch>(["fromWorkspace"])],
  },
};
