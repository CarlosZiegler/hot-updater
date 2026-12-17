import { Check, ChevronsUpDown, Layers } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import type { ConsoleProject, ConsoleWorkspace } from "../../../index";

function validOrigin(project: ConsoleProject) {
  try {
    const url = new URL(project.url);
    return url.protocol === "https:" && url.href === url.origin + "/";
  } catch {
    return false;
  }
}

/** Navigation has to reload the document so no query state follows a project. */
export function ProjectSwitcher({
  workspace,
}: {
  workspace: ConsoleWorkspace;
}) {
  const projects = workspace.projects.filter(validOrigin);
  const current = projects.find(
    (project) => project.id === workspace.currentProjectId,
  );
  if (!current) return null;
  const organizations = new Map(
    projects.map((project) => [
      project.organizationId,
      project.organizationName,
    ]),
  );
  return (
    <div className="px-2 pt-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Switch project, ${current.organizationName}, ${current.name}`}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg border bg-background px-2 py-1.5 text-left hover:bg-sidebar-accent group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:p-0"
        >
          <Layers
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <span className="flex min-w-0 flex-1 flex-col group-data-[collapsible=icon]:hidden">
            <span className="truncate text-xs text-muted-foreground">
              {current.organizationName}
            </span>
            <span className="truncate text-sm font-medium">{current.name}</span>
          </span>
          <ChevronsUpDown
            aria-hidden
            className="size-3.5 text-muted-foreground group-data-[collapsible=icon]:hidden"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-52">
          {Array.from(organizations, ([id, name]) => (
            <DropdownMenuGroup key={id}>
              <DropdownMenuLabel>{name}</DropdownMenuLabel>
              {projects
                .filter((project) => project.organizationId === id)
                .map((project) => (
                  <DropdownMenuItem
                    key={project.id}
                    className="max-md:min-h-11"
                    render={
                      <a
                        href={project.url}
                        aria-label={project.name}
                        rel="noreferrer"
                        aria-current={
                          project.id === current.id ? "page" : undefined
                        }
                      />
                    }
                  >
                    <span className="truncate">{project.name}</span>
                    {project.id === current.id ? (
                      <Check aria-hidden className="ml-auto" />
                    ) : null}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
