import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

import { type App, type Registry, inviteUrl, projectSlug } from "./apps";
import { Projects, type ProjectSearch } from "./Projects";
vi.mock("./Credentials", () => ({
  Credentials: ({ editTeam }: { editTeam: () => void }) => (
    <button onClick={editTeam}>Edit Apple team</button>
  ),
}));
vi.mock("@/components/ThemeProvider", () => ({
  useTheme: () => ({ theme: "dark", setTheme: vi.fn() }),
}));

const app: App = {
  id: "app-one",
  slug: "atlas",
  name: "Atlas",
  role: "admin",
  members: [
    { userId: "me", name: "Robin", email: "robin@example.com", role: "admin" },
    {
      userId: "org",
      name: "Alex",
      email: "alex@example.com",
      role: "admin",
      inherited: true,
    },
    {
      userId: "member",
      name: "Sam",
      email: "sam@example.com",
      role: "developer",
    },
  ],
  invitations: [],
};
const other: App = {
  id: "app-two",
  slug: "north",
  name: "North",
  role: "viewer",
  members: [],
  invitations: [],
};
const initial: Registry = {
  userId: "me",
  organization: "Demo",
  canCreate: true,
  apps: [app, other],
  pending: [],
};
const expiresAt = "2099-12-30T12:00:00Z";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

function mount({
  registry = initial,
  search = "",
  result = initial,
  status = 200,
}: {
  registry?: Registry;
  search?: string;
  result?: Registry;
  status?: number;
} = {}) {
  window.history.replaceState(null, "", `/projects${search}`);
  const request = vi.fn(async (_url: string, options: RequestInit) => {
    if (_url === "/api/auth/profile")
      return Response.json({
        user: {
          name: "Robin",
          email: "robin@example.com",
          image: null,
          joined: 1700000000000,
        },
        methods: [{ provider: "github", linked: true, removable: false }],
        sessions: [
          {
            id: "current",
            current: true,
            agent: "Firefox",
            created: 1700000000000,
            expires: 1900000000000,
          },
        ],
      });
    if (_url === "/api/auth/mcp") return Response.json({ connections: [] });
    if (_url === "/api/auth/second-factor")
      return Response.json({ enabled: false, recovered: false });
    if (options.method === "POST") return Response.json(result);
    return Response.json(registry, { status });
  });
  vi.stubGlobal("fetch", request);
  function TestWorkspace() {
    const [params, setParams] = useState<ProjectSearch>(
      Object.fromEntries(new URLSearchParams(search)),
    );
    return (
      <TooltipProvider>
        <SidebarProvider>
          <Projects
            shared={false}
            principal={{ name: "Robin", email: "robin@example.com" }}
            key={params.account}
            search={params}
            go={(next) => {
              const url = new URL("/projects", window.location.origin);
              for (const [key, value] of Object.entries(next))
                if (value) url.searchParams.set(key, value);
              window.history.pushState(null, "", url);
              setParams(next);
            }}
          >
            {(current, view) => (
              <input
                aria-label="Project operation"
                data-view={view}
                defaultValue={current.slug}
              />
            )}
          </Projects>
        </SidebarProvider>
      </TooltipProvider>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TestWorkspace />
    </QueryClientProvider>,
  );
  return request;
}

it("switches projects, clears operation state and hides management for viewers", async () => {
  mount({ search: "?app=app-one" });
  const operation = await screen.findByLabelText("Project operation");
  fireEvent.change(operation, { target: { value: "local draft" } });
  expect(screen.getByRole("button", { name: "Members" })).toBeDefined();
  expect(screen.queryByText("North")).toBeNull();
  fireEvent.click(screen.getByLabelText("Switch project, Atlas"));
  fireEvent.click(await screen.findByRole("option", { name: /North/ }));
  expect(window.location.search).toBe("?app=north");
  expect(screen.getByDisplayValue("north")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "CLI" }));
  expect(screen.getByDisplayValue("hu projects link north")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Members" })).toBeNull();
  expect(screen.queryByText("Project access")).toBeNull();
  expect(screen.queryByRole("button", { name: "Invite member" })).toBeNull();
});

it("never silently selects the first project when a stale project link opens", async () => {
  mount({ search: "?app=missing" });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "project is unavailable",
  );
  expect(screen.queryByLabelText("Project operation")).toBeNull();
});

it("suggests a slug, preserves edits and selects the created project", async () => {
  const request = mount({ registry: { ...initial, apps: [] } });
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  const name = screen.getByLabelText("Project name");
  fireEvent.change(name, { target: { value: "Átlas iOS" } });
  fireEvent.change(screen.getByDisplayValue("atlas-ios"), {
    target: { value: "atlas" },
  });
  fireEvent.change(name, { target: { value: " Atlas " } });
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  await screen.findByText("Project created.");
  expect(request).toHaveBeenLastCalledWith(
    "/api/auth/apps",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ action: "create", name: "Atlas", slug: "atlas" }),
    }),
  );
  expect(window.location.search).toBe("?app=atlas");
  expect(projectSlug("a".repeat(47) + " --- suffix")).toBe("a".repeat(47));
});

it("does not grant access on opening a link and explicitly accepts the matching invitation", async () => {
  const request = mount({
    search: "?invite=abc",
    registry: {
      ...initial,
      apps: [],
      canCreate: false,
      pending: [
        {
          id: "abc",
          appId: other.id,
          name: other.name,
          role: other.role,
          expiresAt,
        },
      ],
    },
    result: { ...initial, apps: [other], canCreate: false },
  });
  const button = await screen.findByRole("button", {
    name: "Accept invitation",
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: "New project" })).toBeNull();
  expect(screen.queryByLabelText("Project operation")).toBeNull();
  fireEvent.click(button);
  await screen.findByText("Invitation accepted.");
  expect(request).toHaveBeenLastCalledWith(
    "/api/auth/apps",
    expect.objectContaining({
      body: JSON.stringify({ action: "accept", invitationId: "abc" }),
    }),
  );
  expect(window.location.search).toBe("?app=north");
  expect(screen.getByDisplayValue("north")).toBeDefined();
});

it("invites with viewer permissions by default and copies a link without unrelated search state", async () => {
  const invitation = {
    id: "invite-1",
    email: "taylor@example.com",
    role: "viewer" as const,
    expiresAt,
  };
  const request = mount({
    search: "?app=atlas&tab=members",
    result: { ...initial, apps: [{ ...app, invitations: [invitation] }] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Invite member" }));
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: invitation.email },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create invitation" }));
  expect(await screen.findByText("Pending invitations")).toBeDefined();
  expect(request).toHaveBeenLastCalledWith(
    "/api/auth/apps",
    expect.objectContaining({
      body: JSON.stringify({
        action: "invite",
        appId: app.id,
        email: invitation.email,
        role: "viewer",
      }),
    }),
  );
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));
  expect(writeText).toHaveBeenCalledWith(
    window.location.origin + "/projects?invite=invite-1",
  );
  expect(inviteUrl("a&b")).toBe(
    window.location.origin + "/projects?invite=a%26b",
  );
});

it("changes the selected member's role only after explicit confirmation", async () => {
  const request = mount({ search: "?app=atlas&tab=members" });
  fireEvent.click(await screen.findByRole("button", { name: "Change role" }));
  const dialog = within(await screen.findByRole("dialog"));
  const button = dialog.getByRole("button", { name: "Change role" });
  expect(button.hasAttribute("disabled")).toBe(true);
  fireEvent.click(dialog.getByRole("combobox"));
  const publisher = await screen.findByRole("option", { name: "Publisher" });
  fireEvent.pointerDown(publisher);
  fireEvent.click(publisher);
  expect(button.hasAttribute("disabled")).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith(
      "/api/auth/apps",
      expect.objectContaining({
        body: JSON.stringify({
          action: "role",
          appId: app.id,
          userId: "member",
          role: "publisher",
        }),
      }),
    ),
  );
});

it("requires confirmation to revoke access to one app", async () => {
  const request = mount({ search: "?app=atlas&tab=members" });
  fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
  expect(request).toHaveBeenCalledTimes(1);
  expect(
    screen.getByText(/sam@example.com will lose access to Atlas/),
  ).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Remove access" }));
  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith(
      "/api/auth/apps",
      expect.objectContaining({
        body: JSON.stringify({
          action: "revoke",
          appId: app.id,
          userId: "member",
        }),
      }),
    ),
  );
});

it("denies project detail on forbidden responses", async () => {
  mount({ status: 403 });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "invited email",
  );
  expect(screen.queryByText("Atlas")).toBeNull();
});

it("cancels a pending link only after confirmation and uses the returned project state", async () => {
  const request = mount({
    search: "?app=atlas&tab=members",
    registry: {
      ...initial,
      apps: [
        {
          ...app,
          invitations: [
            {
              id: "pending",
              email: "pending@example.com",
              role: "viewer",
              expiresAt,
            },
          ],
        },
      ],
    },
  });
  fireEvent.click(
    await screen.findByRole("button", { name: "Cancel invitation" }),
  );
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "Cancel invitation",
    }),
  );
  await waitFor(() =>
    expect(screen.queryByText("Pending invitations")).toBeNull(),
  );
  expect(request).toHaveBeenLastCalledWith(
    "/api/auth/apps",
    expect.objectContaining({
      body: JSON.stringify({ action: "cancel", invitationId: "pending" }),
    }),
  );
});

it("keeps the form open on a slug conflict without echoing the server response", async () => {
  const request = mount();
  fireEvent.click(await screen.findByRole("button", { name: "New project" }));
  request.mockResolvedValueOnce(
    Response.json({ error: "private detail" }, { status: 409 }),
  );
  fireEvent.change(screen.getByLabelText("Project name"), {
    target: { value: "Atlas" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create project" }));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "slug is taken",
  );
  expect(screen.queryByText("private detail")).toBeNull();
  expect(screen.getByDisplayValue("Atlas")).toBeDefined();
});

it("keeps the active project when another project sorts first after a change", async () => {
  mount({
    search: "?app=atlas&tab=members",
    result: { ...initial, apps: [other, app] },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove access" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByLabelText("Switch project, Atlas")).toBeDefined();
});

it("shows the linked invitation first without sharing unrelated query parameters", async () => {
  const pending = [app, other].map((item) => ({
    id: item.slug,
    appId: item.id,
    name: item.name,
    role: item.role,
    expiresAt,
  }));
  mount({
    search: "?invite=north",
    registry: { ...initial, apps: [], canCreate: false, pending },
  });
  const [accept] = await screen.findAllByRole("button", {
    name: "Accept invitation",
  });
  const label = accept.getAttribute("aria-describedby");
  expect(label && document.getElementById(label)?.textContent).toBe(
    "Join North as Viewer",
  );
});

it("never displays a malformed project slug as a command to run", async () => {
  mount({ registry: { ...initial, apps: [{ ...app, slug: "bad slug" }] } });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Unable to read project details",
  );
  expect(screen.queryByText(/hu projects link/)).toBeNull();
});

it("keeps the active tool on project switch and discards the previous draft", async () => {
  mount({ search: "?app=atlas&tab=push" });
  const first = await screen.findByLabelText("Project operation");
  fireEvent.change(first, { target: { value: "private draft" } });
  fireEvent.click(screen.getByLabelText("Switch project, Atlas"));
  fireEvent.click(await screen.findByRole("option", { name: /North/ }));
  expect(window.location.search).toBe("?app=north&tab=push");
  expect(screen.getByDisplayValue("north").getAttribute("data-view")).toBe(
    "push",
  );
  expect(screen.queryByDisplayValue("private draft")).toBeNull();
  expect(screen.queryByRole("link", { name: /Release center/ })).toBeNull();
});

it("resets the project on account switch even with identical project slugs", async () => {
  const accounts = [
    { id: "a", name: "Studio" },
    { id: "b", name: "Labs" },
  ];
  const request = mount({
    search: "?account=a&app=atlas&tab=activity",
    registry: { ...initial, organization: "Studio", accountId: "a", accounts },
  });
  fireEvent.click(await screen.findByLabelText("Switch organization, Studio"));
  request.mockResolvedValueOnce(
    Response.json({
      ...initial,
      organization: "Labs",
      accountId: "b",
      accounts,
      apps: [{ ...app, id: "different", name: "Another app" }],
    }),
  );
  fireEvent.click(await screen.findByRole("menuitem", { name: "Labs" }));
  await screen.findByText("Another app");
  expect(window.location.search).toBe("?account=b");
  expect(screen.queryByLabelText("Project operation")).toBeNull();
  expect(request.mock.calls.at(-1)?.[0]).toBe("/api/auth/apps?account=b");
  expect(inviteUrl("i", "b")).toBe(
    window.location.origin + "/projects?account=b&invite=i",
  );
});

it("keeps the Apple team on the selected organization and allows clearing it", async () => {
  const registry = {
    ...initial,
    accountId: "a",
    accounts: [{ id: "a", name: "Demo", appleTeamId: "ABCDEFGHI1" }],
  };
  const request = mount({ search: "?account=a", registry, result: registry });
  fireEvent.click(await screen.findByRole("button", { name: "Credentials" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Edit Apple team" }),
  );
  fireEvent.change(screen.getByDisplayValue("ABCDEFGHI1"), {
    target: { value: "" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() =>
    expect(request).toHaveBeenLastCalledWith(
      "/api/auth/apps?account=a",
      expect.objectContaining({
        body: JSON.stringify({ action: "setAppleTeam", appleTeamId: null }),
      }),
    ),
  );
});

it("shows workspace counts and project icons across layouts without repeating roles", async () => {
  const today = 20000;
  const snapshot = {
    today,
    ...initial,
    apps: [
      {
        ...app,
        summary: {
          icon: "iVBORw0KGgoAAAAAAAAAAAAAAAAAAAAAAAAAA",
          latestBuild: today * 86400000,
          latestVersion: "1.2.3",
          latestPlatform: "ios",
          latestOperation: null,
          latestAction: null,
          latestState: null,
          daily: [
            {
              day: today - 40,
              builds: 30,
              ios: 30,
              android: 0,
              operations: 0,
              failed: 0,
            },
            {
              day: today,
              builds: 7,
              ios: 4,
              android: 3,
              operations: 2,
              failed: 1,
            },
          ],
        },
      },
      {
        ...other,
        summary: {
          latestBuild: null,
          latestVersion: null,
          latestPlatform: null,
          latestOperation: null,
          latestAction: null,
          latestState: null,
          daily: [],
        },
      },
    ],
  };
  mount({ registry: snapshot });
  const region = within(
    await screen.findByRole("region", { name: "Available projects" }),
  );
  expect(region.queryByText("Admin")).toBeNull();
  expect(region.getByText("4 iOS · 3 Android")).toBeTruthy();
  expect(region.getByText("1 failed")).toBeTruthy();
  expect(region.getByText("1 / 2")).toBeTruthy();
  const atlas = region.getByRole("button", { name: "Open Atlas" });
  expect(atlas.querySelector("img")?.src).toMatch(/^data:image\/png;base64,/);
  fireEvent.click(region.getByLabelText("Grid view"));
  await waitFor(() =>
    expect(
      region.getByLabelText("Grid view").getAttribute("aria-pressed"),
    ).toBe("true"),
  );
  fireEvent.change(region.getByLabelText("Filter projects"), {
    target: { value: "north" },
  });
  expect(region.queryByRole("button", { name: "Open Atlas" })).toBeNull();
  expect(region.getByText("4 iOS · 3 Android")).toBeTruthy();
  cleanup();
  mount({ registry: snapshot });
  expect(
    (await screen.findByLabelText("Grid view")).getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(screen.getByLabelText("List view"));
  fireEvent.click(screen.getByRole("button", { name: "Open North" }));
  expect(window.location.search).toBe("?app=north");
});

it("opens personal settings from the avatar and returns to the selected project view", async () => {
  mount({ search: "?app=atlas&tab=activity" });
  await screen.findByLabelText("Project operation");
  const trigger = screen.getByRole("button", { name: "Account settings" });
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Profile" }));
  expect(
    ((await screen.findByLabelText("Display name")) as HTMLInputElement).value,
  ).toBe("Robin");
  expect((screen.getByLabelText("Email") as HTMLInputElement).readOnly).toBe(
    true,
  );
  expect(screen.queryByLabelText("Project operation")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Security" }));
  await screen.findByText("GitHub");
  await screen.findByRole("button", { name: "Set up authenticator" });
  expect(screen.queryByText("Google")).toBeNull();
  expect(screen.queryByText("Disconnect")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Sessions" }));
  await screen.findByText("This browser");
  fireEvent.click(screen.getByRole("tab", { name: "MCP" }));
  await screen.findByText("No active connections.");
  fireEvent.click(screen.getByRole("button", { name: "Back to Atlas" }));
  expect(
    (await screen.findByLabelText("Project operation")).getAttribute(
      "data-view",
    ),
  ).toBe("activity");
});
it("does not grant credential access from the URL to a non-admin", async () => {
  const request = mount({
    registry: { ...initial, canCreate: false },
    search: "?settings=credentials",
  });
  await screen.findByText("Only organization admins can manage credentials.");
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Edit Apple team")).toBeNull();
});
