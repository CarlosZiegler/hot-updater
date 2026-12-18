import { createFileRoute, useLoaderData } from "@tanstack/react-router";

import { ProjectOperations } from "@/components/features/workspaces/ProjectOperations";
import {
  Projects,
  type ProjectSearch,
} from "@/components/features/workspaces/Projects";
import { SidebarProvider } from "@/components/ui/sidebar";

export const Route = createFileRoute("/projects")({
  validateSearch: (raw: Record<string, unknown>): ProjectSearch => {
    const search: ProjectSearch = {};
    for (const key of [
      "account",
      "app",
      "tab",
      "pair",
      "invite",
      "settings",
    ] as const) {
      if (Object.hasOwn(raw, key) && raw[key] != null)
        search[key] = String(raw[key]);
    }
    return search;
  },
  component: ProjectsRoute,
});
function ProjectsRoute() {
  const { access } = useLoaderData({ from: "__root__" });
  const owner =
    access.status === "authorized" && !!access.principal.workspace?.managedApps;
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  if (
    !owner &&
    !(access.status === "forbidden" && access.principal.managedApps)
  )
    return <p className="p-5">Projects are unavailable.</p>;
  return (
    <SidebarProvider>
      <Projects
        key={search.account}
        search={search}
        shared={owner}
        principal={access.principal}
        go={(next, replace) => void navigate({ search: next, replace })}
      >
        {(app, view) => <ProjectOperations app={app} view={view} />}
      </Projects>
    </SidebarProvider>
  );
}
