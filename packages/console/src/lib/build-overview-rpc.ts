import { createServerFn } from "@tanstack/react-start";

import { overviewBuild, overviewLimit } from "./build-overview";
import { consoleAccess } from "./console-access";

export const getBuildOverview = createServerFn({ method: "GET" })
  .middleware([consoleAccess])
  .handler(async () => {
    const { prepareConfig } = await import("./server/config.server");
    const { core, config } = await prepareConfig();
    if (config.overviewSnapshot !== undefined) {
      const { readOverviewSnapshot } =
        await import("./server/overview-snapshot.server");
      return readOverviewSnapshot(config.overviewSnapshot);
    }
    const rows = await core.listNativeBuilds({
      order: "desc",
      limit: overviewLimit,
    });
    return {
      apple: config.appleRelease
        ? await (
            await import("./server/overview-snapshot.server")
          ).loadAppleRelease(config.appleRelease)
        : null,
      source: null,
      rows: rows.map(overviewBuild),
      asOf: Date.now(),
    };
  });
