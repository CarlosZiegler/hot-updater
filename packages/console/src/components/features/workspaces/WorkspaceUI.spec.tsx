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

import { buildDays, type Build, ProjectBuilds } from "./ProjectBuilds";
import { ProjectPush } from "./ProjectPush";
import { CopyField } from "./WorkspaceUI";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const status = {
  providers: { apns: "configured", fcm: "missing", expo: false },
  connected: true,
  enabled: false,
  devices: 0,
  key: null,
  recent: [],
};
const app = { id: "test-project-00000001", name: "Atlas", role: "admin" };
function mount(role: string) {
  const request = vi.fn(async () => Response.json(status));
  vi.stubGlobal("fetch", request);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProjectPush app={{ ...app, role }} />
    </QueryClientProvider>,
  );
  return request;
}
it("loads placeholders before showing only the selected project's copy fields", async () => {
  const writeText = vi.fn(async (_text: string) => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  mount("admin");
  expect(
    screen.getByRole("status").querySelector('[data-slot="skeleton"]'),
  ).toBeTruthy();
  fireEvent.click(
    await screen.findByRole("button", { name: "Copy Project ID" }),
  );
  expect(writeText).toHaveBeenCalledWith(app.id);
  fireEvent.click(
    screen.getByRole("button", { name: "Copy Worker secret name" }),
  );
  expect(writeText).toHaveBeenCalledWith("NATIVE_PUSH_PROJECTS");
  fireEvent.click(screen.getByRole("button", { name: "Copy POST endpoint" }));
  expect(writeText).toHaveBeenCalledWith(location.origin + "/api/auth/push");
  fireEvent.click(screen.getByRole("button", { name: "Request examples" }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByRole("button", { name: "Copy JSON body" }));
  expect(JSON.parse(writeText.mock.calls.at(-1)?.[0] ?? "{}")).toMatchObject({
    provider: "apns",
    action: "register",
  });
});
it("keeps a generated key masked and selects the whole field if copying fails", async () => {
  vi.stubGlobal("navigator", {
    ...navigator,
    clipboard: {
      writeText: vi.fn().mockRejectedValue(new Error("Unavailable")),
    },
  });
  render(
    <CopyField
      value="example-token"
      secret
      label="New server key"
      copyLabel="Copy key"
    />,
  );
  const field = screen.getByLabelText("New server key") as HTMLInputElement;
  expect(field.type).toBe("password");
  fireEvent.click(screen.getByRole("button", { name: "Copy key" }));
  await waitFor(() => expect(field.selectionEnd).toBe(field.value.length));
  expect(field.selectionStart).toBe(0);
});
it("hides administrative setup and test controls from viewers", async () => {
  mount("viewer");
  await screen.findByText("Direct delivery");
  expect(screen.queryByText("Project setup")).toBeNull();
  expect(screen.queryByText("Send a test")).toBeNull();
  expect(screen.queryByText("Create server key")).toBeNull();
});
it("does not enable sending when dismissed", async () => {
  const request = mount("admin");
  fireEvent.click(
    await screen.findByRole("button", { name: "Enable sending" }),
  );
  fireEvent.click(
    within(await screen.findByRole("alertdialog")).getByRole("button", {
      name: "Cancel",
    }),
  );
  expect(request).toHaveBeenCalledTimes(1);
});
function build(date: string): Build {
  return {
    version: "1",
    channel: "preview",
    platform: "ios",
    created: Date.parse(date),
    source: "Runner",
    cache: null,
  };
}
it("counts recent builds on UTC days with gaps and a bounded range", () => {
  const data = buildDays([
    build("2026-02-20T01:00Z"),
    build("2026-02-20T00:00Z"),
    build("2026-02-18T23:59Z"),
    build("2026-01-01T23:59Z"),
  ]);
  expect(data).toHaveLength(14);
  expect(data.slice(-3).map((d) => d.builds)).toEqual([1, 0, 2]);
  expect(data[0].startMs).toBe(Date.parse("2026-02-07T00:00:00.000Z"));
});
it("does not infer cache misses from absent reports or chart a single day", () => {
  render(<ProjectBuilds builds={[build("2026-01-20T12:00Z")]} />);
  expect(screen.getByText("No cache data reported")).toBeDefined();
  expect(screen.queryByRole("slider")).toBeNull();
});
