import type {
  AnyHotUpdaterPlugin,
  ConfiguredDatabase,
  StorageAdapter,
} from "@hot-updater/plugin-core";

export type ConsoleAuthProvider = "google" | "github";

/** An authorized project has its own console origin and isolated data bindings. */
export type ConsoleProject = Readonly<{
  id: string;
  name: string;
  organizationId: string;
  organizationName: string;
  url: string;
}>;

export type ConsoleWorkspace = Readonly<{
  managedApps?: boolean;
  currentProjectId: string;
  projects: readonly ConsoleProject[];
  canManageMembers: boolean;
}>;

export type ConsolePrincipal = Readonly<{
  requiresSecondFactor?: boolean;
  managedApps?: boolean;
  email: string;
  workspace?: ConsoleWorkspace;
  /** An eligible signed-in user still needs an invitation to this project. */
  requiresProjectAccess?: boolean;
  name?: string | null;
  image?: string | null;
}>;

export type ConsoleAccess =
  | { status: "unauthenticated" }
  | { status: "forbidden"; principal: ConsolePrincipal }
  | { status: "authorized"; principal: ConsolePrincipal };

export type ConsoleAuthAdapter = Readonly<{
  handle(request: Request): Promise<Response>;
  getAccess(request: Request): Promise<ConsoleAccess>;
  isPasswordEnabled?(request: Request): boolean;
  getProviders(request: Request): Promise<readonly ConsoleAuthProvider[]>;
}>;

export type HotUpdaterConsoleConfig = Readonly<{
  /**
   * The database your server runs on, such as `dynamoDB(...)`, or
   * `standaloneRepository(...)`, which reaches a self-hosted server through
   * its admin API.
   */
  database: ConfiguredDatabase;
  /** The storage your server lists; the console reads bundle files with it. */
  storage: StorageAdapter;
  /**
   * The plugins your server runs, such as the `plugins` a managed provider
   * package exports or `[insights(), apiKeys()]`. The console runs them over
   * `database` as the server does, and shows only the built-in features of
   * the plugins listed. With `standaloneRepository`, they run on the server,
   * and the console shows the features its admin API serves.
   */
  plugins?: readonly AnyHotUpdaterPlugin[];
  console?: {
    /** The Git repository whose commits the console links bundles to. */
    gitUrl?: string;
    /** Optional host-provided preview history, isolated from the build registry. */
    overviewSnapshot?: string;
    /** A named Apple release summary alongside the live registry. */
    appleRelease?: string | (() => Promise<string | null>);
    /**
     * The signed-in emails that may approve iPhones and iPads for ad hoc
     * builds, each of which the next build registers with your Apple account
     * and spends one of its yearly device slots on. Left out or empty, nobody
     * approves in this Console: approve from a terminal with
     * `npx hot-updater native-build devices add`. The emails come from the
     * Console's sign-in, so a custom auth adapter must supply verified ones.
     */
    deviceApprovers?: readonly string[];
  };
}>;

export type HotUpdaterConsoleConfigSource =
  | HotUpdaterConsoleConfig
  | ((
      request: Request,
    ) => HotUpdaterConsoleConfig | Promise<HotUpdaterConsoleConfig>);

export const defineConsoleConfig = <
  const TConfig extends HotUpdaterConsoleConfigSource,
>(
  config: TConfig,
): TConfig => config;
