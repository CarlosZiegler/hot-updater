import { createServerFn } from "@tanstack/react-start";

import { overviewBuild, overviewLimit } from "./build-overview";
import { consoleAccess } from "./console-access";

export const getBuildOverview = createServerFn({ method: "GET" })
  .middleware([consoleAccess])
  .handler(async () => {
    const { prepareConfig } = await import("./server/config.server");
    const { core } = await prepareConfig();
    const rows = await core.listNativeBuilds({
      order: "desc",
      limit: overviewLimit,
    });
    return { rows: rows.map(overviewBuild), asOf: Date.now() };
  });
