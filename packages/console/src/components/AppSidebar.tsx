import { Link, useRouterState } from "@tanstack/react-router";
import {
  LayoutDashboard,
  ArrowLeft,
  Rocket,
  LogOut,
  HardDrive,
  Moon,
  Package,
  Sun,
  Users,
} from "lucide-react";
import { type ReactElement, type ReactNode, useState } from "react";
import { toast } from "sonner";

import { useFeatureUi } from "@/components/features/FeatureSlots";
import { isIosBrowser } from "@/components/features/native-builds/IosInstall";
import { ProjectSwitcher } from "@/components/features/workspaces/ProjectSwitcher";
import {
  projectDestination,
  sectionLabels,
} from "@/components/features/workspaces/release-navigation";
import { HotUpdaterLogo } from "@/components/HotUpdaterLogo";
import { useTheme } from "@/components/ThemeProvider";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { forgetKeptIosDevice } from "@/lib/ios-devices-api";
import { consolePathFromRouter } from "@/lib/native-builds";

import type { ConsolePrincipal, ConsoleWorkspace } from "../index";
import {
  ProfileMenu,
  type SettingsPage,
} from "./features/workspaces/ProfileMenu";

type NavigationItem = {
  readonly label: string;
  readonly group: "Releases" | "Monitoring" | "Settings";
  readonly icon: ReactNode;
  readonly active: boolean;
  readonly link: ReactElement;
};

export function ConsoleBrand() {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
      <HotUpdaterLogo className="size-6 shrink-0" />
      <span className="text-sm font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
        Hot Updater
      </span>
    </div>
  );
}

export function AppSidebar({
  principal,
  canSignOut = false,
  workspace,
}: {
  principal?: ConsolePrincipal;
  canSignOut?: boolean;
  workspace?: ConsoleWorkspace;
}) {
  const { setOpenMobile } = useSidebar();
  const closeMobileSidebar = () => setOpenMobile(false);
  const featureUi = useFeatureUi();
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;

  const navigation: readonly NavigationItem[] = [
    {
      label: "Overview",
      group: "Releases",
      icon: <LayoutDashboard />,
      active: currentPath === "/overview",
      link: <Link to="/overview" onClick={closeMobileSidebar} />,
    },
    {
      label: "Bundles",
      group: "Releases",
      icon: <Package />,
      active: currentPath === "/",
      link: (
        <Link
          to="/"
          hash={workspace?.managedApps ? "bundles" : undefined}
          onClick={closeMobileSidebar}
          search={{
            afterReleaseId: undefined,
            beforeReleaseId: undefined,
            channelId: undefined,
            enabled: undefined,
            releaseId: undefined,
            platform: undefined,
            artifactId: undefined,
            scopeKey: undefined,
          }}
        />
      ),
    },
    {
      label: "Native builds",
      group: "Releases",
      icon: <HardDrive />,
      // A build's page keeps its list's item active.
      active:
        currentPath === "/native-builds" ||
        currentPath.startsWith("/native-builds/"),
      link: (
        <Link to="/native-builds" onClick={closeMobileSidebar} search={{}} />
      ),
    },
    // Each feature that is on adds its item, as the feature registry lists it.
    ...featureUi.flatMap<NavigationItem>(
      ({ feature, features, label, navigation }) =>
        navigation === undefined
          ? []
          : [
              {
                label,
                group: feature === "insights" ? "Monitoring" : "Settings",
                icon: navigation.icon,
                active: navigation.paths.includes(currentPath),
                link: navigation.link({
                  features,
                  onClick: closeMobileSidebar,
                }),
              },
            ],
    ),
  ];

  const managed = !!workspace?.managedApps;
  const destination = projectDestination(
    routerState.location.search?.fromWorkspace,
  );
  const title = destination.app ? "Back to project" : "Back to projects";
  const detail = destination.app
    ? destination.app + " · " + sectionLabels[destination.tab ?? "builds"]
    : undefined;
  const groups = managed
    ? ["Releases", "Monitoring", "Settings"]
    : ["Navigation"];
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader
        className={managed ? "gap-0 border-b pt-0" : "h-12 justify-center"}
      >
        {managed && <ConsoleBrand />}
        {managed ? (
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton
                size="lg"
                className="gap-2.5 text-sm"
                tooltip={detail ? title + " · " + detail : title}
                render={
                  <Link
                    to="/projects"
                    search={{ ...destination, fromWorkspace: undefined }}
                    onClick={closeMobileSidebar}
                  />
                }
              >
                <ArrowLeft aria-hidden />
                <span className="grid min-w-0 gap-0.5 text-left leading-tight group-data-[collapsible=icon]:hidden">
                  <span className="font-medium">{title}</span>
                  {detail && (
                    <span className="truncate text-xs text-muted-foreground">
                      {detail}
                    </span>
                  )}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : (
          <Link
            to="/"
            onClick={closeMobileSidebar}
            search={{
              afterReleaseId: undefined,
              beforeReleaseId: undefined,
              channelId: undefined,
              enabled: undefined,
              releaseId: undefined,
              platform: undefined,
              artifactId: undefined,
              scopeKey: undefined,
            }}
            className="flex items-center gap-3 p-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-2 max-md:min-h-11"
          >
            <HotUpdaterLogo className="h-7 w-7 shrink-0" />
            <div className="flex flex-col gap-0 group-data-[collapsible=icon]:hidden">
              <span className="text-sm font-semibold tracking-tight text-sidebar-foreground leading-tight">
                Hot Updater
              </span>
              <span className="text-[10px] text-sidebar-foreground/60 leading-tight">
                Console
              </span>
            </div>
          </Link>
        )}
      </SidebarHeader>

      <SidebarContent>
        {managed ? (
          <div className="flex items-center gap-2.5 px-4 pt-4 pb-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
            <Rocket className="size-4 shrink-0 text-primary" aria-hidden />
            <div className="grid gap-0.5 group-data-[collapsible=icon]:hidden">
              <span className="text-sm font-semibold">Release center</span>
              <span className="text-xs text-muted-foreground">
                All projects · Admin only
              </span>
            </div>
          </div>
        ) : workspace ? (
          <ProjectSwitcher workspace={workspace} />
        ) : null}
        {groups.map((group) => {
          const items = managed
            ? navigation.filter((item) => item.group === group)
            : navigation;
          if (!items.length) return null;
          return (
            <SidebarGroup key={group}>
              <SidebarGroupLabel>{group}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map((item) => (
                    <SidebarMenuItem key={item.label}>
                      <SidebarMenuButton
                        className={
                          managed
                            ? "min-h-9 text-sm max-md:min-h-11 data-active:[&_svg]:text-primary"
                            : undefined
                        }
                        aria-current={item.active ? "page" : undefined}
                        isActive={item.active}
                        render={item.link}
                        tooltip={item.label}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
        {workspace?.canManageMembers && !workspace.managedApps ? (
          <SidebarGroup>
            <SidebarGroupLabel>Organization</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  isActive={currentPath === "/members"}
                  render={<Link to="/members" onClick={closeMobileSidebar} />}
                  tooltip="Members"
                >
                  <Users />
                  <span>Members</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      <ConsoleFooter
        principal={principal}
        openSettings={(settings) => {
          const query = new URLSearchParams({ ...destination, settings });
          window.location.assign("/projects?" + query);
        }}
        canSignOut={canSignOut}
        currentPath={currentPath}
      />
    </Sidebar>
  );
}

export function ConsoleFooter({
  principal,
  openSettings,
  canSignOut,
  currentPath,
}: {
  principal?: ConsolePrincipal;
  openSettings?: (page: SettingsPage) => void;
  canSignOut: boolean;
  currentPath: string;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const { theme, setTheme } = useTheme();
  const signOut = async () => {
    setSigningOut(true);
    try {
      // Only an iPhone or iPad holds this Safari's proof of itself.
      if (isIosBrowser(navigator)) {
        await forgetKeptIosDevice(
          consolePathFromRouter(window.location, currentPath),
        );
      }
      const response = await fetch("/api/auth/sign-out", {
        body: "{}",
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      if (!response.ok) throw new Error("Sign-out failed. Please try again.");
      window.location.reload();
    } catch {
      setSigningOut(false);
      toast.error("Sign-out failed. Please try again.");
    }
  };

  return (
    <SidebarFooter>
      {principal && openSettings ? (
        <ProfileMenu
          principal={principal}
          openSettings={openSettings}
          signingOut={signingOut}
          signOut={() => void signOut()}
        />
      ) : (
        <SidebarMenu>
          {canSignOut ? (
            <SidebarMenuItem>
              <SidebarMenuButton
                disabled={signingOut}
                onClick={() => void signOut()}
                tooltip="Sign out"
              >
                <LogOut />
                <span>{signingOut ? "Signing out…" : "Sign out"}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : null}
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              tooltip={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
              <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      )}
      {/* The Console's license asks a hosted service to keep this notice. */}
      <a
        href="https://hot-updater.dev"
        target="_blank"
        rel="noreferrer"
        className="px-2 pb-1 text-[11px] text-sidebar-foreground/60 hover:text-sidebar-foreground group-data-[collapsible=icon]:hidden max-md:flex max-md:min-h-11 max-md:items-center"
      >
        Powered by hot-updater
      </a>
    </SidebarFooter>
  );
}
