import { Link } from "@tanstack/react-router";
import {
  Activity,
  Bell,
  HardDrive,
  Layers,
  Plus,
  Pin,
  Building2,
  Check,
  ChevronDown,
  FolderOpen,
  Rocket,
  ChevronRight,
  Settings2,
  Terminal,
  Users,
} from "lucide-react";
import { useState } from "react";

import { ConsoleFooter } from "@/components/AppSidebar";
import { HotUpdaterLogo } from "@/components/HotUpdaterLogo";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";

import { type App, type Registry, roles } from "./apps";
import {
  releaseOrigin,
  sectionLabels,
  type Section,
} from "./release-navigation";

const sections = [
  { id: "builds", icon: HardDrive, group: "Project" },
  { id: "activity", icon: Activity, group: "Project" },
  { id: "push", icon: Bell, group: "Project" },
  {
    id: "configuration",
    icon: Settings2,
    group: "Settings",
  },
  { id: "members", icon: Users, group: "Settings" },
  { id: "cli", icon: Terminal, group: "Settings" },
] as const;

function visible(app: App) {
  return sections.filter(
    ({ id }) =>
      (id !== "members" || app.role === "admin") &&
      (id !== "configuration" || app.role !== "viewer"),
  );
}

export function projectSection(app: App, tab?: string) {
  return visible(app).find(({ id }) => id === tab) ?? sections[0];
}

function ProjectMark({ app }: { app?: App }) {
  return (
    <span
      aria-hidden
      className="grid size-6 shrink-0 place-items-center rounded-full border bg-background text-xs font-semibold text-foreground"
    >
      {app ? (
        Array.from(app.name)[0]?.toUpperCase()
      ) : (
        <Layers className="size-4" />
      )}
    </span>
  );
}

export function ProjectNavigation({
  pinned,
  loading,
  registry,
  selected,
  section,
  shared,
  busy,
  select,
  create,
  account,
  directory,
  createAccount,
  appleTeam,
}: {
  pinned?: string;
  loading: boolean;
  registry?: Registry;
  selected?: App;
  section?: Section;
  shared: boolean;
  busy: boolean;
  select: (app: App, section?: Section) => void;
  create: () => void;
  account: (id: string) => void;
  directory: () => void;
  createAccount: () => void;
  appleTeam: () => void;
}) {
  const { setOpenMobile } = useSidebar();
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState("");
  const choices =
    registry?.apps
      .filter((app) =>
        (app.name + " " + app.slug)
          .toLowerCase()
          .includes(filter.trim().toLowerCase()),
      )
      .sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned)) ?? [];
  function open(app: App, tab?: Section) {
    setOpenMobile(false);
    select(app, tab);
  }
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-12 flex-row items-center gap-2 px-4 group-data-[collapsible=icon]:justify-center">
        <HotUpdaterLogo className="size-6 shrink-0" />
        <span className="text-sm font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
          Hot Updater
        </span>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="gap-2">
          {loading && (
            <>
              <Skeleton className="h-10 w-full rounded-full" />
              <Skeleton className="h-10 w-full rounded-full" />
              <Skeleton className="mt-4 h-6 w-3/4" />
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-6 w-5/6" />
            </>
          )}
          {registry && (
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={busy}
                aria-label={"Switch organization, " + registry.organization}
                className="flex min-h-10 max-md:min-h-11 items-center gap-2 rounded-full border bg-muted/80 px-2.5 text-left text-sm hover:bg-muted group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">
                  <Building2 className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">
                  {registry.organization}
                </span>
                <ChevronDown className="size-3.5 text-muted-foreground group-data-[collapsible=icon]:hidden" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-60">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Organizations</DropdownMenuLabel>
                  {registry.accounts?.map((a) => (
                    <DropdownMenuItem
                      key={a.id}
                      onClick={() => {
                        setOpenMobile(false);
                        account(a.id);
                      }}
                      className="min-h-10 focus:bg-muted focus:text-foreground"
                    >
                      <Building2 />
                      <span className="truncate">{a.name}</span>
                      {a.id === registry.accountId && (
                        <Check className="ml-auto" />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                {registry.canCreateAccount && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="min-h-10 focus:bg-muted focus:text-foreground"
                      onClick={() => {
                        setOpenMobile(false);
                        createAccount();
                      }}
                    >
                      <Plus />
                      Create organization
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {registry && registry.apps.length > 0 && (
            <Combobox
              open={expanded}
              autoHighlight
              filter={null}
              inputValue={filter}
              onInputValueChange={setFilter}
              onOpenChange={(open) => {
                setExpanded(open);
                if (!open) setFilter("");
              }}
              disabled={busy}
              isItemEqualToValue={(item: App, current: App) =>
                item.id === current.id
              }
              itemToStringLabel={(item: App) => item.name}
              items={choices}
              value={selected ?? null}
              onValueChange={(app: App | null) => {
                if (app) open(app, section);
              }}
            >
              <ComboboxTrigger
                aria-label={
                  selected
                    ? "Switch project, " + selected.name
                    : "Choose project"
                }
                className="flex min-h-10 max-md:min-h-11 w-full items-center gap-2 rounded-full border bg-muted/80 px-2 text-left hover:bg-muted group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:[&>svg]:hidden"
              >
                <ProjectMark app={selected} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold group-data-[collapsible=icon]:hidden">
                  {selected?.name ?? "Choose project"}
                </span>
              </ComboboxTrigger>
              <ComboboxContent className="w-64 min-w-(--anchor-width) flex flex-col rounded-xl shadow-lg">
                <ComboboxInput
                  aria-label="Find a project"
                  placeholder="Find a project…"
                  showTrigger={false}
                />
                <ComboboxEmpty>No matching projects.</ComboboxEmpty>
                <ComboboxList className="min-h-0 flex-1">
                  {(app: App) => (
                    <ComboboxItem
                      key={app.id}
                      value={app}
                      className="py-2 data-highlighted:bg-muted data-highlighted:text-foreground"
                    >
                      <ProjectMark app={app} />
                      <span className="grid min-w-0 gap-0.5">
                        <span className="truncate text-sm font-medium">
                          {app.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {app.slug} · {roles[app.role].label}
                        </span>
                      </span>
                      {app.id === pinned && (
                        <Pin
                          aria-label="Pinned"
                          className="ml-auto size-3.5 text-muted-foreground"
                        />
                      )}
                    </ComboboxItem>
                  )}
                </ComboboxList>
                <div className="shrink-0 border-t p-1 text-xs">
                  <Button
                    variant="ghost"
                    type="button"
                    className="min-h-9 w-full justify-start gap-2 max-md:min-h-11"
                    onClick={() => {
                      setOpenMobile(false);
                      setExpanded(false);
                      setFilter("");
                      directory();
                    }}
                  >
                    <FolderOpen className="size-4" />
                    All projects
                  </Button>
                  {registry.canCreate && (
                    <Button
                      variant="ghost"
                      type="button"
                      className="min-h-9 w-full justify-start gap-2 max-md:min-h-11"
                      onClick={() => {
                        setOpenMobile(false);
                        setExpanded(false);
                        setFilter("");
                        create();
                      }}
                    >
                      <Plus className="size-4" />
                      New project
                    </Button>
                  )}
                </div>
              </ComboboxContent>
            </Combobox>
          )}
        </SidebarGroup>
        {selected &&
          (["Project", "Settings"] as const).map((group) => (
            <SidebarGroup key={group}>
              <SidebarGroupLabel>{group}</SidebarGroupLabel>
              <SidebarMenu>
                {visible(selected)
                  .filter((item) => item.group === group)
                  .map(({ id, icon: Icon }) => (
                    <SidebarMenuItem key={id}>
                      <SidebarMenuButton
                        className="min-h-9 text-sm max-md:min-h-11 data-active:[&_svg]:text-primary"
                        tooltip={sectionLabels[id]}
                        aria-current={section === id ? "page" : undefined}
                        isActive={section === id}
                        disabled={busy}
                        onClick={() => open(selected, id)}
                      >
                        <Icon />
                        <span>{sectionLabels[id]}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        {(shared || (registry?.canCreate && registry.accounts)) && (
          <SidebarGroup>
            <SidebarGroupLabel>
              {shared ? "Administration" : "Organization"}
            </SidebarGroupLabel>
            <SidebarMenu>
              {shared && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    size="lg"
                    className="gap-2.5 text-sm"
                    tooltip="Release center · All projects"
                    disabled={loading || busy}
                    render={
                      <Link
                        to="/overview"
                        disabled={loading || busy}
                        search={{
                          fromWorkspace: releaseOrigin(
                            registry?.accountId,
                            selected?.slug,
                            section,
                          ),
                        }}
                        onClick={() => setOpenMobile(false)}
                      />
                    }
                  >
                    <Rocket aria-hidden />
                    <span className="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                      <span className="font-medium">Release center</span>
                      <span className="text-xs text-muted-foreground">
                        All projects
                      </span>
                    </span>
                    <ChevronRight
                      className="ml-auto text-muted-foreground group-data-[collapsible=icon]:hidden"
                      aria-hidden
                    />
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              {registry?.canCreate && registry.accounts && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    className="min-h-9 text-sm max-md:min-h-11"
                    tooltip="Apple Developer"
                    onClick={() => {
                      setOpenMobile(false);
                      appleTeam();
                    }}
                  >
                    <Settings2 />
                    <span>Apple Developer</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>
      <ConsoleFooter currentPath="/projects" canSignOut />
    </Sidebar>
  );
}
