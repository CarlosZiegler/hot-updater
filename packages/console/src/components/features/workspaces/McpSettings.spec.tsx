import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { Registry } from "./apps";
import { McpSettings } from "./McpSettings";

const registry: Registry = {
  accountId: "demo",
  canCreate: false,
  userId: "guest",
  organization: "Demo",
  apps: [
    {
      id: "one",
      name: "Atlas",
      slug: "atlas",
      role: "viewer",
      members: [],
      invitations: [],
    },
  ],
  pending: [],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("requires a project, a pairing code and explicit approval before granting read access", async () => {
  const changes: unknown[] = [];
  let active = false;
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    expect(path).toBe("/api/auth/mcp");
    const body = JSON.parse(String(init.body));
    if (body.action !== "list") {
      changes.push(body);
      active = body.action === "approve";
    }
    return Response.json({
      connections: active
        ? [
            {
              id: "session",
              project: "Atlas",
              created: Date.now(),
              expires: Date.now() + 60000,
              pending: 0,
            },
          ]
        : [],
    });
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <McpSettings registry={registry} />
    </QueryClientProvider>,
  );
  await screen.findByText("No active connections.");
  const review = screen.getByRole("button", { name: "Review access" });
  expect(review.hasAttribute("disabled")).toBe(true);
  const code = Date.now() + "-" + "a".repeat(32);
  fireEvent.change(screen.getByLabelText("Pairing code"), {
    target: { value: code },
  });
  expect(review.hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.click(await screen.findByRole("option", { name: "Atlas" }));
  fireEvent.click(review);
  const dialog = await screen.findByRole("alertdialog");
  expect(dialog.textContent).toContain("Demo / Atlas");
  expect(changes).toEqual([]);
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Approve connection" }),
  );
  await screen.findByText("Read only");
  expect(changes).toEqual([
    { action: "approve", accountId: "demo", appId: "one", code },
  ]);
  expect(
    (screen.getByLabelText("Pairing code") as HTMLInputElement).value,
  ).toBe("");
  fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
  fireEvent.click(await screen.findByRole("button", { name: "Revoke access" }));
  await screen.findByText("No active connections.");
  expect(changes[1]).toEqual({
    action: "revoke",
    accountId: "demo",
    id: "session",
  });
});
