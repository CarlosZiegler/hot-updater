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

it.each(["global", "organization"])(
  "requires an explicit %s confirmation and sends no project ID",
  async (scope) => {
    const calls: unknown[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      const data = JSON.parse(String(init.body));
      if (data.action === "approve") calls.push(data);
      return Response.json({
        connections: calls.length
          ? [
              {
                scope,
                id: "session",
                organization: "Demo",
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
    expect(
      screen
        .getByRole("tab", { name: "Project" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    fireEvent.click(
      screen.getByRole("tab", {
        name: scope === "global" ? "Global" : "Organization",
      }),
    );
    expect(screen.queryByRole("combobox")).toBeNull();
    const code = Date.now() + "-" + "a".repeat(32);
    fireEvent.change(screen.getByLabelText("Pairing code"), {
      target: { value: code },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review access" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain(
      scope === "global" ? "all organizations" : "in Demo",
    );
    expect(calls).toEqual([]);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Approve connection" }),
    );
    await screen.findByText(
      scope === "global"
        ? "Global · All accessible projects"
        : "Organization · Demo",
    );
    expect(calls).toEqual([
      { action: "approve", accountId: "demo", scope, code },
    ]);
    expect(
      screen
        .getByRole("tab", { name: "Project" })
        .getAttribute("aria-selected"),
    ).toBe("true");
  },
);
