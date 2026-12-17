import { createFileRoute, useLoaderData } from "@tanstack/react-router";

import {
  CliPairing,
  ProjectOperations,
} from "@/components/features/workspaces/ProjectOperations";
import { Projects } from "@/components/features/workspaces/Projects";
import { SidebarTrigger } from "@/components/ui/sidebar";
export const Route = createFileRoute("/projects")({ component: ProjectsRoute });
function ProjectsRoute() {
  const { access } = useLoaderData({ from: "__root__" });
  const owner =
    access.status === "authorized" && access.principal.workspace?.managedApps;
  if (
    !owner &&
    !(access.status === "forbidden" && access.principal.managedApps)
  )
    return <p className="p-5">Projects are unavailable.</p>;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        {owner && <SidebarTrigger />}
        <h1 className="font-semibold">Projects</h1>
      </header>
      <main className="mx-auto flex max-w-5xl flex-col gap-5 p-4 text-sm md:p-8">
        <CliPairing />
        <Projects>{(app) => <ProjectOperations app={app} />}</Projects>
      </main>
    </div>
  );
}
