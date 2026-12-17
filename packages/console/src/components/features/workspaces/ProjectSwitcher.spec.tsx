import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { ProjectSwitcher } from "./ProjectSwitcher";

const project = {
  id: "atlas",
  name: "Atlas",
  organizationId: "one",
  organizationName: "North",
  url: "https://atlas.example.com",
};
const workspace = {
  currentProjectId: project.id,
  projects: [
    project,
    {
      ...project,
      id: "orbit",
      name: "Orbit",
      organizationId: "two",
      organizationName: "West",
      url: "https://orbit.example.com",
    },
    { ...project, id: "bad", name: "Bad", url: "javascript:void(0)" },
  ],
  canManageMembers: false,
};

afterEach(cleanup);
it("groups projects and links directly to the other console without forwarding filters", async () => {
  render(<ProjectSwitcher workspace={workspace} />);
  fireEvent.click(
    screen.getByRole("button", { name: "Switch project, North, Atlas" }),
  );
  const other = await screen.findByRole("menuitem", { name: "Orbit" });
  expect(other.getAttribute("href")).toBe("https://orbit.example.com");
  expect(screen.getByText("West")).toBeTruthy();
  expect(screen.queryByText("Bad")).toBeNull();
});
it("never guesses a project if the active one is missing", () => {
  render(
    <ProjectSwitcher
      workspace={{ ...workspace, currentProjectId: "unknown" }}
    />,
  );
  expect(screen.queryByRole("button")).toBeNull();
});
