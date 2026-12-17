import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { Members } from "./Members";
import { inviteLink } from "./organization";

vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const project = {
  organizationId: "north",
  organizationName: "North",
  id: "atlas",
  name: "Atlas",
  url: "https://atlas.example.com",
};
function renderMembers() {
  const invite = {
    id: "one",
    projectId: "atlas",
    status: "pending",
    expiresAt: "2099-01-01",
    email: "atlas@example.com",
  };
  const request = vi.fn(async (url: string, options: RequestInit) => {
    if (options.method === "POST") return Response.json({});
    if (url.includes("list-invitations"))
      return Response.json([
        invite,
        {
          ...invite,
          id: "two",
          email: "other@example.com",
          projectId: "other",
        },
        {
          ...invite,
          id: "three",
          expiresAt: "2001-01-01",
          email: "old@example.com",
        },
      ]);
    return Response.json({
      members: [
        {
          id: "user",
          user: { name: "Robin", email: "robin@example.com" },
          role: "member",
        },
      ],
      total: 1,
    });
  });
  vi.stubGlobal("fetch", request);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Members project={project} />
    </QueryClientProvider>,
  );
  return request;
}
it("only shares active invitations to the current project", async () => {
  renderMembers();
  await screen.findByText("atlas@example.com");
  expect(screen.queryByText("other@example.com")).toBeNull();
  expect(screen.queryByText("old@example.com")).toBeNull();
  expect(inviteLink("a&b")).toBe(
    window.location.origin + "/?invitationId=a%26b",
  );
});
it("creates invitations with the ordinary member role", async () => {
  const request = renderMembers();
  await screen.findByText("Robin");
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "new@example.com" },
  });
  fireEvent.click(screen.getByText("Create invitation"));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      "/api/auth/organization/invite-member",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          organizationId: "north",
          email: "new@example.com",
          role: "member",
        }),
      }),
    ),
  );
});
it("warns before removing a member from every project", async () => {
  const request = renderMembers();
  fireEvent.click(await screen.findByText("Remove"));
  await screen.findByText(/will lose access to every project/);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(request.mock.calls.some(([, opts]) => opts.method === "POST")).toBe(
    false,
  );
});
