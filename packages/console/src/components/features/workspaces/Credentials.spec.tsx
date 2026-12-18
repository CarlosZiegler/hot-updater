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

import type { Registry } from "./apps";
import { Credentials } from "./Credentials";

const registry: Registry = {
  accountId: "studio",
  accounts: [{ id: "studio", name: "Studio", appleTeamId: "ABCDEF1234" }],
  canCreate: true,
  userId: "owner",
  organization: "Studio",
  apps: [
    {
      id: "one",
      name: "Atlas",
      slug: "atlas",
      role: "admin",
      members: [],
      invitations: [],
    },
  ],
  pending: [],
};
const team = {
  id: "alpha",
  kind: "appleTeam",
  reference: "ABCDEF1234",
  label: "Team A",
  team: null,
};
function mount(data: Registry = registry) {
  const editTeam = vi.fn();
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <Credentials registry={data} editTeam={editTeam} />
    </QueryClientProvider>,
  );
  return editTeam;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("excludes project-only admins from the credential library", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  mount({ ...registry, canCreate: false });
  expect(screen.getByRole("alert").textContent).toContain(
    "organization administrators",
  );
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps the existing organization team setting and saves public team references", async () => {
  const fetch = vi
    .fn()
    .mockImplementationOnce(async () =>
      Response.json({ entries: [], links: [] }),
    )
    .mockImplementationOnce(async () =>
      Response.json({ entries: [team], links: [] }),
    );
  vi.stubGlobal("fetch", fetch);
  const edit = mount();
  fireEvent.click(await screen.findByRole("button", { name: "Edit team ID" }));
  expect(edit).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    "/api/auth/credentials?account=studio",
    expect.objectContaining({
      method: "POST",
      body: '{"action":"list"}',
      cache: "no-store",
    }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Add Apple Developer team" }),
  );
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByDisplayValue("ABCDEF1234")).toBeTruthy();
  fireEvent.change(dialog.getByLabelText("Display name"), {
    target: { value: "Team A" },
  });
  fireEvent.click(dialog.getByRole("button", { name: "Save reference" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    action: "add",
    kind: "appleTeam",
    reference: "ABCDEF1234",
    label: "Team A",
    team: null,
  });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByRole("tab", { name: /Library/ }));
  expect(await screen.findByDisplayValue("ABCDEF1234")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Copy Team A" })).toBeTruthy();
});
it("only enables references for the chosen team's project", async () => {
  const fetch = vi.fn().mockImplementation(async () =>
    Response.json({
      entries: [
        team,
        {
          id: "b",
          kind: "apns",
          team: "beta",
          label: "Other team",
          reference: "local://push-key",
        },
        {
          id: "c",
          kind: "profile",
          team: "alpha",
          label: "Distribution",
          reference: "local://profile",
        },
      ],
      links: [{ appId: "one", kind: "appleTeam", id: "alpha" }],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  mount();
  expect(
    (await screen.findByLabelText("Provisioning profile")).hasAttribute(
      "disabled",
    ),
  ).toBe(false);
  expect(
    screen
      .getByLabelText("Apple Push Notifications (APNs)")
      .hasAttribute("disabled"),
  ).toBe(true);
  fireEvent.click(screen.getByRole("tab", { name: /Library/ }));
  expect(
    (await screen.findByLabelText("Remove Team A")).hasAttribute("disabled"),
  ).toBe(true);
});
