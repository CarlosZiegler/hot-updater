import { createFileRoute, useLoaderData } from "@tanstack/react-router";

import { Members } from "@/components/features/workspaces/Members";
import { SidebarTrigger } from "@/components/ui/sidebar";

import type { ConsoleWorkspace } from "../index";

export const Route = createFileRoute("/members")({ component: MembersRoute });
function MembersRoute() {
  const { access } = useLoaderData({ from: "__root__" });
  const workspace: ConsoleWorkspace | undefined =
    access.status === "authorized" ? access.principal.workspace : undefined;
  if (workspace?.managedApps)
    return (
      <a className="p-5 underline" href="/projects">
        Manage project members
      </a>
    );
  const project = workspace?.projects.find(
    (p) => p.id === workspace.currentProjectId,
  );
  if (!project || !workspace?.canManageMembers)
    return (
      <div className="flex items-center gap-3 p-4 text-sm">
        <SidebarTrigger /> Member management is unavailable.
      </div>
    );
  return <Members project={project} />;
}
