import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  HeadContent,
  Navigate,
  Outlet,
  useRouterState,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { AppSidebar } from "@/components/AppSidebar";
import { ConsoleAccessPage } from "@/components/ConsoleAccessPage";
import { releaseSearch } from "@/components/features/workspaces/release-search";
import { SecondFactorChallenge } from "@/components/features/workspaces/SecondFactor";
import { NotFoundPage } from "@/components/NotFoundPage";
import { SchemaMigrationRequired } from "@/components/SchemaMigrationRequired";
import { ThemeProvider } from "@/components/ThemeProvider";
import { Button } from "@/components/ui/button";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  getConsoleAccessRpc,
  getConsoleAuthProvidersRpc,
} from "@/lib/auth-rpc";
import { consoleFeaturesQueryOptions } from "@/lib/console-features-api";
import { useSchemaMigration } from "@/lib/schema-migration-api";

import type { ConsoleWorkspace, ConsolePrincipal } from "../index";

import appCss from "../styles.css?url";

const LOCAL_DEBUG_HOSTS = new Set(["127.0.0.1", "localhost"]);

type LocalDevtools = {
  readonly Devtools: typeof import("@tanstack/react-devtools").TanStackDevtools;
  readonly RouterPanel: typeof import("@tanstack/react-router-devtools").TanStackRouterDevtoolsPanel;
};

export const Route = createRootRouteWithContext<{
  readonly queryClient: QueryClient;
}>()({
  ...releaseSearch,
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        name: "theme-color",
        content: "#1f1d1c",
      },
      {
        name: "color-scheme",
        content: "dark light",
      },
      {
        title: "Hot Updater Console",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),

  loader: async ({ context }) => {
    const [access, providers] = await Promise.all([
      getConsoleAccessRpc(),
      getConsoleAuthProvidersRpc(),
    ]);
    // The authorized layout's navigation shows only the features on, so they
    // load with it; the query keeps them for the visit.
    if (access.status === "authorized") {
      await context.queryClient.prefetchQuery(consoleFeaturesQueryOptions());
    }
    return { access, providers };
  },

  component: RootLayout,
  notFoundComponent: NotFoundPage,
  shellComponent: RootDocument,
});

export function RootDocument({ children }: { children: React.ReactNode }) {
  const [localDevtools, setLocalDevtools] = useState<LocalDevtools | null>(
    null,
  );

  useEffect(() => {
    if (!import.meta.env.DEV || typeof window === "undefined") {
      return;
    }

    if (LOCAL_DEBUG_HOSTS.has(window.location.hostname)) {
      void Promise.all([
        import("@tanstack/react-devtools"),
        import("@tanstack/react-router-devtools"),
        import("react-grab/core"),
      ]).then(
        ([{ TanStackDevtools }, { TanStackRouterDevtoolsPanel }, { init }]) => {
          setLocalDevtools({
            Devtools: TanStackDevtools,
            RouterPanel: TanStackRouterDevtoolsPanel,
          });
          init({
            activationKey: (event) =>
              event.key.toLowerCase() === "c" && event.metaKey,
          });
        },
      );
    }
  }, []);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider defaultTheme="dark">
          <TooltipProvider>
            {children}
            <Toaster />
            {localDevtools ? (
              <localDevtools.Devtools
                config={{
                  position: "bottom-right",
                }}
                plugins={[
                  {
                    name: "Tanstack Router",
                    render: <localDevtools.RouterPanel />,
                  },
                ]}
              />
            ) : null}
          </TooltipProvider>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}

function RootLayout() {
  const { access, providers } = Route.useLoaderData();

  if (access.status === "forbidden" && access.principal.requiresSecondFactor)
    return <SecondFactorChallenge />;
  if (access.status === "forbidden" && access.principal.managedApps)
    return <GuestConsole />;
  if (access.status !== "authorized") {
    return <ConsoleAccessPage access={access} providers={providers} />;
  }

  return (
    <AuthorizedConsole
      principal={access.principal}
      workspace={access.principal.workspace}
      canSignOut={providers.length > 0}
    />
  );
}

function AuthorizedConsole({
  principal,
  canSignOut,
  workspace,
}: {
  principal: ConsolePrincipal;
  canSignOut: boolean;
  workspace?: ConsoleWorkspace;
}) {
  const schema = useSchemaMigration();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const href = useRouterState({ select: (s) => s.location.href });
  const [enteredAtHome] = useState(href === "/");
  useEffect(() => {
    if (
      import.meta.env.DEV &&
      typeof window !== "undefined" &&
      LOCAL_DEBUG_HOSTS.has(window.location.hostname)
    ) {
      void import("react-grab");
    }
  }, []);
  if (workspace?.managedApps && enteredAtHome && href === "/" && !schema.status)
    return <Navigate to="/projects" replace />;
  if (workspace?.managedApps && path === "/projects" && !schema.status)
    return <Outlet />;
  return (
    <SidebarProvider>
      <AppSidebar
        principal={workspace?.managedApps ? principal : undefined}
        workspace={workspace}
        canSignOut={canSignOut}
      />
      <SidebarInset className="min-h-0 min-w-0 overflow-hidden">
        {schema.status ? (
          <SchemaMigrationRequired
            status={schema.status}
            onRetry={schema.retry}
          />
        ) : (
          <Outlet />
        )}
      </SidebarInset>
    </SidebarProvider>
  );
}

function GuestConsole() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [error, setError] = useState(false);
  if (path === "/") return <Navigate to="/projects" replace />;
  if (path === "/projects") return <Outlet />;
  const logout = async () => {
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }).catch(() => null);
    if (response?.ok) window.location.replace("/projects");
    else setError(true);
  };
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex justify-between border-b p-4 text-sm">
        <a href="/projects">Hot Updater · Projects</a>
        {error && <span role="alert">Sign-out failed.</span>}
        <Button variant="outline" type="button" onClick={() => void logout()}>
          Sign out
        </Button>
      </header>
      <a className="m-auto underline" href="/projects">
        Open your projects
      </a>
      <a
        className="p-3 text-xs text-muted-foreground"
        href="https://hot-updater.dev"
      >
        Powered by hot-updater
      </a>
    </div>
  );
}
