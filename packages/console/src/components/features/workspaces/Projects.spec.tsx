import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { type App, type Registry, inviteUrl, projectSlug } from "./apps";
import { Projects } from "./Projects";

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
    if (options.method === "POST") return Response.json(result);
    return Response.json(registry, { status });
  });
  vi.stubGlobal("fetch", request);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Projects>
        {(current) => (
          <input
            key="marker"
            aria-label="Project operation"
            defaultValue={current.slug}
          />
        )}
      </Projects>
    </QueryClientProvider>,
  );
  return request;
}

it("switches projects, clears operation state and hides management for viewers", async () => {
  mount({ search: "?app=app-one" });
  const operation = await screen.findByLabelText("Project operation");
  fireEvent.change(operation, { target: { value: "local draft" } });
  expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Change role" })).toHaveLength(
    1,
  );
  fireEvent.click(screen.getByRole("button", { name: /North/ }));
  expect(window.location.search).toBe("?app=north");
  expect(screen.getByDisplayValue("north")).toBeDefined();
  expect(screen.getByText("hu projects link north")).toBeDefined();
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
  const request = mount();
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
  const request = mount();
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
  mount({ result: { ...initial, apps: [other, app] } });
  fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove access" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByDisplayValue("atlas")).toBeDefined();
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
