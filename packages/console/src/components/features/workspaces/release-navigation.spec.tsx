import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createMemoryHistory,
  createRouter,
  RouterProvider,
  Outlet,
} from "@tanstack/react-router";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route as OverviewRoute } from "@/routes/overview";

import { ProjectNavigation } from "./ProjectNavigation";
import { projectDestination, releaseOrigin } from "./release-navigation";
import { releaseSearch } from "./release-search";

vi.mock("@/lib/console-features-api", () => ({
  useConsoleFeatures: () => ({
    data: {
      features: {
        insights: true,
        insightsAnalytics: true,
        remoteConfig: true,
        apiKeys: true,
      },
      remote: false,
    },
  }),
}));
vi.mock("@/components/ThemeProvider", () => ({
  useTheme: () => ({ theme: "light", setTheme: vi.fn() }),
}));
const workspace = {
  managedApps: true,
  canManageMembers: true,
  projects: [],
  currentProjectId: "shared",
};
const app = {
  name: "Atlas",
  slug: "atlas",
  id: "one",
  role: "admin" as const,
  members: [],
  invitations: [],
};
const registry = {
  accountId: "studio",
  organization: "Demo",
  userId: "me",
  canCreate: true,
  apps: [app],
  pending: [],
};
const pages = [
  ["Overview", "/overview"],
  ["Bundles", "/"],
  ["Native builds", "/native-builds"],
  ["Insights", "/insights"],
  ["Remote Config", "/remote-config"],
  ["API keys", "/api-keys"],
] as const;
function mount(entry: string) {
  vi.stubGlobal("scrollTo", vi.fn());
  const root = createRootRoute({ ...releaseSearch, component: Outlet });
  const projects = createRoute({
    getParentRoute: () => root,
    path: "/projects",
    component: () => (
      <ProjectNavigation
        registry={registry}
        selected={app}
        section="push"
        shared
        loading={false}
        busy={false}
        select={vi.fn()}
        create={vi.fn()}
        directory={vi.fn()}
        account={vi.fn()}
        createAccount={vi.fn()}
        credentials={vi.fn()}
      />
    ),
  });
  const routes = pages.map(([, path]) =>
    createRoute({
      getParentRoute: () => root,
      path,
      component: () => <AppSidebar workspace={workspace} />,
    }),
  );
  const router = createRouter({
    routeTree: root.addChildren([projects, ...routes]),
    history: createMemoryHistory({ initialEntries: [entry] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <SidebarProvider>
          <RouterProvider router={router} />
        </SidebarProvider>
      </TooltipProvider>
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("returns to the same account, app and section after admin navigation and reload", async () => {
  const router = mount(
    "/projects?account=studio&app=atlas&tab=push&invite=private",
  );
  const entryLink = await screen.findByRole("link", { name: /Release center/ });
  expect(screen.getByLabelText("Hot Updater").tagName).toBe("svg");
  fireEvent.click(entryLink);
  for (const [name, path] of pages) {
    const item = await screen.findByRole("link", { name });
    if (name !== "Overview") fireEvent.click(item);
    await waitFor(() => expect(router.state.location.pathname).toBe(path));
    expect(screen.getByLabelText("Hot Updater").tagName).toBe("svg");
    expect(screen.getByText("Hot Updater")).toBeTruthy();
    expect(router.state.location.search).toEqual({
      fromWorkspace: "studio/atlas/push",
    });
  }
  const entry = router.state.location.href;
  cleanup();
  const refreshed = mount(entry);
  fireEvent.click(
    await screen.findByRole("link", {
      name: /Back to project.*atlas.*Push notifications/,
    }),
  );
  await waitFor(() =>
    expect(refreshed.state.location.pathname).toBe("/projects"),
  );
  expect(refreshed.state.location.search).toEqual({
    account: "studio",
    app: "atlas",
    tab: "push",
  });
});
it("keeps the way back to the project when the overview's filters change", async () => {
  vi.stubGlobal("scrollTo", vi.fn());
  const root = createRootRoute({ ...releaseSearch, component: Outlet });
  const overview = OverviewRoute.update({
    id: "/overview",
    path: "/overview",
    getParentRoute: () => root,
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([overview]),
    history: createMemoryHistory({
      initialEntries: ["/overview?period=7d&fromWorkspace=studio/atlas/push"],
    }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SidebarProvider>
        <RouterProvider router={router as never} />
      </SidebarProvider>
    </QueryClientProvider>,
  );
  const week = await screen.findByRole("button", { name: "Last 7 days" });
  expect(week.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "iOS" }));
  await waitFor(() =>
    expect(router.state.location.search).toEqual({
      fromWorkspace: "studio/atlas/push",
      period: "7d",
      platform: "ios",
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Last 14 days" }));
  await waitFor(() =>
    expect(router.state.location.search).toEqual({
      fromWorkspace: "studio/atlas/push",
      platform: "ios",
    }),
  );
});
it("offers the project directory when opening an admin link directly", async () => {
  mount("/native-builds");
  const link = await screen.findByRole("link", { name: "Back to projects" });
  expect(link.getAttribute("href")).toBe("/projects");
});
it("only accepts known workspace destinations", () => {
  expect(projectDestination(releaseOrigin("team"))).toEqual({
    account: "team",
  });
  expect(projectDestination(releaseOrigin("team", "app-one"))).toEqual({
    account: "team",
    app: "app-one",
  });
  for (const value of [
    "https://example.com",
    "team/test/prototype",
    "team/test/cli/more",
    "../test/cli",
    "team/test/constructor",
    null,
  ])
    expect(projectDestination(value)).toEqual({});
});
