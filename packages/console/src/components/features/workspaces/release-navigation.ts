export const sectionLabels = {
  builds: "Builds",
  activity: "Activity",
  push: "Push notifications",
  configuration: "Configuration",
  members: "Members",
  cli: "CLI",
} as const;

export type Section = keyof typeof sectionLabels;

// Preserve only the resolved location. Invitations and CLI challenges stay on /projects.
export function releaseOrigin(
  account?: string,
  app?: string,
  section?: Section,
) {
  if (!account || !/^[a-zA-Z0-9_-]{1,128}$/.test(account)) return undefined;
  if (!app) return account;
  if (app.length > 48 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(app))
    return account;
  return [account, app, section ?? "builds"].join("/");
}

export function projectDestination(origin: unknown): {
  account?: string;
  app?: string;
  tab?: Section;
} {
  if (typeof origin !== "string" || origin.length > 200) return {};
  const [account, app, tab] = origin.split("/");
  if (!account || (tab && !Object.hasOwn(sectionLabels, tab))) return {};
  if (releaseOrigin(account, app, tab as Section) !== origin) return {};
  return app
    ? { account, app, ...(tab === "builds" ? {} : { tab: tab as Section }) }
    : { account };
}
